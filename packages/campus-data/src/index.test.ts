import { describe, expect, it } from "vitest";
import {
  matchStagingRecord,
  normalizeCampusLogoBuffer,
  parseAisheCsv,
  parseRorDumpRecords,
  resolveLogoCandidates,
  resolveUniqueCampusSlug,
  trigramSimilarity,
} from "./index.js";

describe("@bbhub/campus-data", () => {
  it("resolves slug collisions with city and country suffixes", () => {
    const taken = new Set(["national-institute-of-technology"]);
    const slug = resolveUniqueCampusSlug("National Institute of Technology", "Trichy", "IN", taken);
    expect(slug).toBe("national-institute-of-technology-trichy");
  });

  it("matches records by ROR ID, registrable domain, and trigram similarity", () => {
    const existing = [
      {
        id: "c-iitd",
        name: "Indian Institute of Technology Delhi",
        countryCode: "IN",
        rorId: "https://ror.org/049tgcd06",
        domains: ["iitd.ac.in"],
      },
    ];

    const byDomain = matchStagingRecord(
      {
        source: "hipo",
        externalId: "1",
        name: "IIT Delhi",
        aliases: [],
        type: "university",
        countryCode: "IN",
        domains: ["cs.iitd.ac.in"],
      },
      existing,
    );
    expect(byDomain.matched).toBe(true);
    if (byDomain.matched) expect(byDomain.method).toBe("domain");

    expect(
      trigramSimilarity(
        "Indian Institute of Technology Delhi",
        "Indian Institute of Technology, Delhi",
      ),
    ).toBeGreaterThan(0.8);
  });

  it("parses AISHE CSV rows and builds 4-step logo fallback chain", () => {
    const csv = [
      "AISHE Code,Name,State,District,Website",
      "U-0101,Rishihood University,Haryana,Sonipat,https://rishihood.edu.in",
    ].join("\n");
    const parsed = parseAisheCsv(csv);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.aisheCode).toBe("U-0101");
    expect(parsed[0]?.domains).toEqual(["rishihood.edu.in"]);

    const logos = resolveLogoCandidates({
      campusId: "c1",
      name: "Rishihood University",
      shortName: "RU",
      domain: "rishihood.edu.in",
      website: "https://rishihood.edu.in",
    });
    expect(logos.candidates.length).toBeGreaterThanOrEqual(2);
    expect(logos.monogramSvg).toContain("RU");
  });

  it("parses ROR v2 education dumps and normalizes logos to 256px and 64px WebP", async () => {
    const parsed = parseRorDumpRecords([
      {
        id: "https://ror.org/049tgcd06",
        types: ["education"],
        names: [
          { value: "Indian Institute of Technology Delhi", types: ["ror_display"] },
          { value: "IITD", types: ["acronym"] },
        ],
        links: [{ type: "website", value: "https://home.iitd.ac.in" }],
        domains: ["iitd.ac.in"],
        locations: [{ geonames_details: { country_code: "IN", name: "Delhi" } }],
      },
      {
        id: "https://ror.org/non-edu",
        types: ["company"],
        names: [{ value: "Ignore Corp", types: ["ror_display"] }],
      },
    ]);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.shortName).toBe("IITD");
    expect(parsed[0]?.domains).toContain("iitd.ac.in");

    const svgBuf = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#E8262B"/></svg>',
    );
    const out = await normalizeCampusLogoBuffer("01937f54-1000-7000-8000-000000000002", svgBuf);
    expect(out.key256).toMatch(
      /^logos\/01937f54-1000-7000-8000-000000000002\/[a-f0-9]{8}-256\.webp$/,
    );
    expect(out.buf256.byteLength).toBeGreaterThan(0);
    expect(out.buf64.byteLength).toBeGreaterThan(0);
  });
});
