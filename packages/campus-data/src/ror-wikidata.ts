import { extractRegistrableDomains, type StagingCampusRecord } from "./matcher.js";

/**
 * Parses a ROR v2 JSON dump array (filtered to type=education).
 * Keeps canonical ROR ID, multilingual names/acronyms, domains, parent/child relations.
 */
export function parseRorDumpRecords(
  items: Array<{
    id: string;
    types?: string[];
    names?: Array<{ value: string; types?: string[]; lang?: string | null }>;
    links?: Array<{ type?: string; value: string }>;
    domains?: string[];
    relationships?: Array<{ type?: string; id: string }>;
    locations?: Array<{
      geonames_details?: {
        country_code?: string;
        country_subdivision_name?: string;
        name?: string;
        lat?: number;
        lng?: number;
      };
    }>;
  }>,
): Array<StagingCampusRecord & { parentRorId?: string | null }> {
  const out: Array<StagingCampusRecord & { parentRorId?: string | null }> = [];

  for (const item of items) {
    const types = (item.types ?? []).map((t) => t.toLowerCase());
    if (!types.includes("education")) continue;

    const rorDisplay =
      item.names?.find((n) => n.types?.includes("ror_display"))?.value ??
      item.names?.[0]?.value ??
      "";
    if (!rorDisplay) continue;

    const acronyms = (item.names ?? [])
      .filter((n) => n.types?.includes("acronym"))
      .map((n) => n.value);
    const aliases = (item.names ?? [])
      .filter((n) => n.value !== rorDisplay)
      .map((n) => n.value)
      .slice(0, 15);

    const loc = item.locations?.[0]?.geonames_details;
    const website =
      item.links?.find((l) => l.type === "website")?.value ?? item.links?.[0]?.value ?? null;
    const parentRel =
      item.relationships?.find((r) => r.type?.toLowerCase() === "parent")?.id ?? null;

    out.push({
      source: "ror",
      externalId: item.id,
      rorId: item.id,
      name: rorDisplay,
      shortName: acronyms[0] ?? null,
      aliases,
      type: parentRel ? "college" : "university",
      countryCode: (loc?.country_code ?? "US").toUpperCase(),
      region: loc?.country_subdivision_name ?? null,
      city: loc?.name ?? null,
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      website,
      domains: extractRegistrableDomains([...(item.domains ?? []), ...(website ? [website] : [])]),
      parentRorId: parentRel,
    });
  }

  return out;
}

/**
 * Fetches latest ROR Zenodo record metadata to locate the current monthly dump archive URL.
 */
export async function fetchLatestRorZenodoMeta(): Promise<{
  recordUrl: string;
  downloadUrl: string | null;
  version: string | null;
}> {
  const res = await fetch(
    "https://zenodo.org/api/records?communities=ror-data&sort=mostrecent&size=1",
  );
  if (!res.ok) {
    return { recordUrl: "https://zenodo.org/records/6347574", downloadUrl: null, version: null };
  }
  const data = (await res.json()) as {
    hits?: {
      hits?: Array<{
        links?: { html?: string };
        metadata?: { version?: string };
        files?: Array<{ key?: string; links?: { self?: string } }>;
      }>;
    };
  };
  const hit = data.hits?.hits?.[0];
  const zipFile = hit?.files?.find((f) => f.key?.endsWith(".zip"));
  return {
    recordUrl: hit?.links?.html ?? "https://zenodo.org/records/6347574",
    downloadUrl: zipFile?.links?.self ?? null,
    version: hit?.metadata?.version ?? null,
  };
}

export type WikidataEnrichment = {
  qid: string;
  logoUrl: string | null;
  website: string | null;
  founded: string | null;
  students: number | null;
  instagram: string | null;
  twitter: string | null;
};

/**
 * Batch Wikidata SPARQL enrichment by QID (P154 logo, P856 website, P571 founded, P2196 students, P2003 Instagram, P2002 X).
 */
export async function fetchWikidataEnrichment(
  qids: string[],
): Promise<Map<string, WikidataEnrichment>> {
  const cleanQids = qids
    .map((q) => q.replace(/^https?:\/\/www\.wikidata\.org\/entity\//i, "").trim())
    .filter((q) => /^Q\d+$/.test(q))
    .slice(0, 50);

  const map = new Map<string, WikidataEnrichment>();
  if (cleanQids.length === 0) return map;

  const valuesClause = cleanQids.map((q) => `wd:${q}`).join(" ");
  const sparql = `
    SELECT ?item ?logo ?website ?founded ?students ?instagram ?twitter WHERE {
      VALUES ?item { ${valuesClause} }
      OPTIONAL { ?item wdt:P154 ?logo . }
      OPTIONAL { ?item wdt:P856 ?website . }
      OPTIONAL { ?item wdt:P571 ?founded . }
      OPTIONAL { ?item wdt:P2196 ?students . }
      OPTIONAL { ?item wdt:P2003 ?instagram . }
      OPTIONAL { ?item wdt:P2002 ?twitter . }
    }
  `;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "BBHubGlobalIngestor/1.0 (mailto:ops@bbhub.app)" },
  });
  if (!res.ok) return map;

  const json = (await res.json()) as {
    results?: {
      bindings?: Array<Record<string, { value: string } | undefined>>;
    };
  };

  for (const row of json.results?.bindings ?? []) {
    const uri = row.item?.value ?? "";
    const qid = uri.split("/").pop() ?? "";
    if (!qid) continue;
    map.set(qid, {
      qid,
      logoUrl: row.logo?.value ?? null,
      website: row.website?.value ?? null,
      founded: row.founded?.value ?? null,
      students: row.students?.value ? Number(row.students.value) : null,
      instagram: row.instagram?.value ?? null,
      twitter: row.twitter?.value ?? null,
    });
  }

  return map;
}
