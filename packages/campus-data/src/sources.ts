import { createHash } from "node:crypto";
import { extractRegistrableDomains, type StagingCampusRecord } from "./matcher.js";

/**
 * Pulls one page of OpenAlex education institutions (CC0).
 */
export async function fetchOpenAlexEducationPage(
  cursor = "*",
  perPage = 100,
): Promise<{
  records: StagingCampusRecord[];
  nextCursor: string | null;
}> {
  const url = new URL("https://api.openalex.org/institutions");
  url.searchParams.set("filter", "type:education");
  url.searchParams.set(
    "select",
    "id,ror,display_name,display_name_acronyms,display_name_alternatives,homepage_url,image_url,geo,country_code,ids",
  );
  url.searchParams.set("per-page", String(perPage));
  url.searchParams.set("cursor", cursor);

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "BBHubGlobalIngestor/1.0 (mailto:ops@bbhub.app)" },
  });
  if (!res.ok) {
    throw new Error(`OpenAlex fetch failed: ${res.status}`);
  }

  const data = (await res.json()) as {
    meta?: { next_cursor?: string | null };
    results?: Array<{
      id: string;
      ror?: string | null;
      display_name: string;
      display_name_acronyms?: string[];
      display_name_alternatives?: string[];
      homepage_url?: string | null;
      image_url?: string | null;
      country_code?: string | null;
      geo?: { city?: string; region?: string; latitude?: number; longitude?: number };
      ids?: { wikidata?: string };
    }>;
  };

  const records: StagingCampusRecord[] = (data.results ?? []).map((item) => ({
    source: "openalex",
    externalId: item.id,
    name: item.display_name,
    shortName: item.display_name_acronyms?.[0] ?? null,
    aliases: [
      ...(item.display_name_acronyms ?? []),
      ...(item.display_name_alternatives ?? []),
    ].slice(0, 12),
    type: "university",
    countryCode: (item.country_code ?? "US").toUpperCase(),
    region: item.geo?.region ?? null,
    city: item.geo?.city ?? null,
    lat: item.geo?.latitude ?? null,
    lng: item.geo?.longitude ?? null,
    website: item.homepage_url ?? null,
    logoSourceUrl: item.image_url ?? null,
    rorId: item.ror ?? null,
    openalexId: item.id,
    wikidataId: item.ids?.wikidata ?? null,
    domains: item.homepage_url ? extractRegistrableDomains([item.homepage_url]) : [],
  }));

  return {
    records,
    nextCursor: data.meta?.next_cursor ?? null,
  };
}

/**
 * Pulls Hipo university-domains-list JSON (MIT license).
 */
export async function fetchHipoDomains(): Promise<StagingCampusRecord[]> {
  const res = await fetch(
    "https://raw.githubusercontent.com/Hipo/university-domains-list/master/world_universities_and_domains.json",
  );
  if (!res.ok) throw new Error(`Hipo fetch failed: ${res.status}`);
  const items = (await res.json()) as Array<{
    name: string;
    alpha_two_code: string;
    "state-province"?: string | null;
    domains?: string[];
    web_pages?: string[];
  }>;

  return items.map((item, idx) => ({
    source: "hipo",
    externalId: `hipo-${item.alpha_two_code}-${idx}`,
    name: item.name,
    aliases: [],
    type: "university",
    countryCode: (item.alpha_two_code || "US").toUpperCase(),
    region: item["state-province"] ?? null,
    website: item.web_pages?.[0] ?? null,
    domains: extractRegistrableDomains(item.domains ?? []),
  }));
}

/**
 * Parses India AISHE CSV export (AISHE Code, Name, State, District, Website, Type).
 */
export function parseAisheCsv(csvText: string): StagingCampusRecord[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const header = (lines[0] ?? "").split(",").map((h) => h.trim().toLowerCase());

  const idxCode = header.findIndex((h) => h.includes("aishe") || h === "code");
  const idxName = header.findIndex((h) => h.includes("name"));
  const idxState = header.findIndex((h) => h.includes("state"));
  const idxCity = header.findIndex((h) => h.includes("district") || h.includes("city"));
  const idxWeb = header.findIndex((h) => h.includes("website"));

  const out: StagingCampusRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = (lines[i] ?? "").split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const aisheCode = cols[idxCode >= 0 ? idxCode : 0] ?? "";
    const name = cols[idxName >= 0 ? idxName : 1] ?? "";
    if (!name) continue;
    const website = idxWeb >= 0 ? cols[idxWeb] || null : null;

    out.push({
      source: "aishe",
      externalId: aisheCode || `aishe-${i}`,
      aisheCode: aisheCode || null,
      name,
      aliases: [],
      type: aisheCode.startsWith("C-")
        ? "college"
        : aisheCode.startsWith("S-")
          ? "standalone"
          : "university",
      countryCode: "IN",
      region: idxState >= 0 ? cols[idxState] || null : null,
      city: idxCity >= 0 ? cols[idxCity] || null : null,
      website,
      domains: website ? extractRegistrableDomains([website]) : [],
    });
  }
  return out;
}

/**
 * 4-step Logo fallback chain:
 *  1. Wikimedia image URL (from OpenAlex/Wikidata P154)
 *  2. logo.dev by domain (requires attribution on free plan)
 *  3. Homepage favicon (/apple-touch-icon.png or /favicon.ico)
 *  4. Deterministic SVG monogram
 */
export function resolveLogoCandidates(input: {
  campusId: string;
  name: string;
  shortName?: string | null;
  wikimediaUrl?: string | null;
  domain?: string | null;
  website?: string | null;
  logoDevToken?: string;
}): { candidates: string[]; monogramSvg: string; sha8: string } {
  const candidates: string[] = [];
  if (input.wikimediaUrl) candidates.push(input.wikimediaUrl);
  if (input.domain && input.logoDevToken) {
    candidates.push(`https://img.logo.dev/${input.domain}?token=${input.logoDevToken}&size=256`);
  }
  if (input.website) {
    const base = input.website.replace(/\/+$/, "");
    candidates.push(`${base}/apple-touch-icon.png`, `${base}/favicon.ico`);
  }

  const sourceLabel = (input.shortName || input.name).trim();
  const label =
    sourceLabel.length <= 4 && !/\s/.test(sourceLabel)
      ? sourceLabel.toUpperCase()
      : sourceLabel
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() ?? "")
          .join("") || "BB";

  const sha8 = createHash("sha256").update(input.campusId).digest("hex").slice(0, 8);
  const monogramSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
    <rect width="256" height="256" rx="48" fill="#E8262B"/>
    <text x="128" y="148" text-anchor="middle" font-family="ui-monospace, monospace" font-weight="700" font-size="84" fill="#FFFFFF">${label}</text>
  </svg>`;

  return { candidates, monogramSvg, sha8 };
}
