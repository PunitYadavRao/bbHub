import { getRegistrableDomain, isBlockedPersonalOrDisposableDomain } from "@bbhub/auth";

export type StagingCampusRecord = {
  source: "openalex" | "ror" | "hipo" | "wikidata" | "aishe";
  externalId: string;
  name: string;
  shortName?: string | null;
  aliases: string[];
  type: "university" | "college" | "standalone";
  countryCode: string;
  region?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  website?: string | null;
  logoSourceUrl?: string | null;
  rorId?: string | null;
  openalexId?: string | null;
  wikidataId?: string | null;
  aisheCode?: string | null;
  domains: string[];
};

export function trigrams(str: string): Set<string> {
  const clean = `  ${str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()}  `;
  const set = new Set<string>();
  for (let i = 0; i <= clean.length - 3; i++) {
    set.add(clean.slice(i, i + 3));
  }
  return set;
}

/** Pure TypeScript pg_trgm-equivalent similarity in [0, 1] */
export function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection += 1;
  }
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : Number((intersection / union).toFixed(4));
}

export function extractRegistrableDomains(urlsOrDomains: string[]): string[] {
  const out = new Set<string>();
  for (const raw of urlsOrDomains) {
    const clean = raw
      .replace(/^https?:\/\//i, "")
      .split("/")[0]
      ?.trim()
      .toLowerCase();
    if (!clean) continue;
    const reg = getRegistrableDomain(clean);
    if (reg && !isBlockedPersonalOrDisposableDomain(reg)) {
      out.add(reg);
    }
  }
  return [...out];
}

export type ExistingCampusTarget = {
  id: string;
  name: string;
  countryCode: string;
  rorId: string | null;
  domains: string[];
};

export type MatchDecision =
  | { matched: true; campusId: string; method: "ror" | "domain" | "trigram"; similarity: number }
  | {
      matched: false;
      candidateCampusId: string | null;
      similarity: number;
      queueForReview: boolean;
    };

/**
 * 3-tier matching strategy per handoff Section 2:
 *  1. Exact ROR ID
 *  2. Registrable domain (eTLD+1 via tldts)
 *  3. Same-country trigram similarity > 0.6; anything <= 0.6 with a close candidate goes to review queue
 */
export function matchStagingRecord(
  record: StagingCampusRecord,
  existing: ExistingCampusTarget[],
): MatchDecision {
  if (record.rorId) {
    const rorHit = existing.find((e) => e.rorId && e.rorId === record.rorId);
    if (rorHit) {
      return { matched: true, campusId: rorHit.id, method: "ror", similarity: 1 };
    }
  }

  const recDomains = new Set(extractRegistrableDomains(record.domains));
  if (recDomains.size > 0) {
    const domHit = existing.find((e) =>
      e.domains.some((d) => recDomains.has(getRegistrableDomain(d) ?? d)),
    );
    if (domHit) {
      return { matched: true, campusId: domHit.id, method: "domain", similarity: 1 };
    }
  }

  let best: { id: string; sim: number } | null = null;
  for (const candidate of existing) {
    if (candidate.countryCode !== record.countryCode) continue;
    const sim = trigramSimilarity(record.name, candidate.name);
    if (!best || sim > best.sim) {
      best = { id: candidate.id, sim };
    }
  }

  if (best && best.sim > 0.6) {
    return { matched: true, campusId: best.id, method: "trigram", similarity: best.sim };
  }

  return {
    matched: false,
    candidateCampusId: best && best.sim > 0.35 ? best.id : null,
    similarity: best?.sim ?? 0,
    queueForReview: Boolean(best && best.sim > 0.35),
  };
}
