import { readFile } from "node:fs/promises";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { eq } from "drizzle-orm";
import { archiveRawDatasetLocal } from "./logo-worker.js";
import {
  matchStagingRecord,
  type ExistingCampusTarget,
  type StagingCampusRecord,
} from "./matcher.js";
import { fetchWikidataEnrichment, parseRorDumpRecords } from "./ror-wikidata.js";
import { resolveUniqueCampusSlug } from "./slug.js";
import { fetchHipoDomains, fetchOpenAlexEducationPage, parseAisheCsv } from "./sources.js";

export type IngestOptions = {
  source: "openalex" | "ror" | "hipo" | "aishe" | "all";
  dryRun: boolean;
  limit: number;
  aisheFile?: string;
  rorFile?: string;
  actorId?: string;
};

export async function runIngestion(opts: IngestOptions) {
  const db = getDb();
  const records: StagingCampusRecord[] = [];
  let rawArchiveKey: string | null = null;

  if (opts.source === "openalex" || opts.source === "all") {
    let cursor: string | null = "*";
    while (cursor && records.length < opts.limit) {
      const page = await fetchOpenAlexEducationPage(
        cursor,
        Math.min(200, opts.limit - records.length),
      );
      records.push(...page.records);
      cursor = page.nextCursor;
      if (page.records.length === 0) break;
    }
    rawArchiveKey = await archiveRawDatasetLocal("openalex", "page.json", JSON.stringify(records));
  }

  if (opts.source === "hipo" || opts.source === "all") {
    const hipo = await fetchHipoDomains();
    const sliced = hipo.slice(0, opts.limit);
    records.push(...sliced);
    rawArchiveKey = await archiveRawDatasetLocal("hipo", "domains.json", JSON.stringify(sliced));
  }

  if ((opts.source === "ror" || opts.source === "all") && opts.rorFile) {
    const raw = await readFile(opts.rorFile, "utf8");
    const parsed = parseRorDumpRecords(JSON.parse(raw) as never);
    records.push(...parsed.slice(0, opts.limit));
    rawArchiveKey = await archiveRawDatasetLocal("ror", "dump.json", raw);
  }

  if ((opts.source === "aishe" || opts.source === "all") && opts.aisheFile) {
    const csv = await readFile(opts.aisheFile, "utf8");
    const parsed = parseAisheCsv(csv);
    records.push(...parsed.slice(0, opts.limit));
    rawArchiveKey = await archiveRawDatasetLocal("aishe", "directory.csv", csv);
  }

  // Enrich OpenAlex records that have Wikidata QIDs
  const qids = records.map((r) => r.wikidataId).filter((q): q is string => Boolean(q));
  if (qids.length > 0 && !opts.dryRun) {
    const wikiMap = await fetchWikidataEnrichment(qids);
    for (const rec of records) {
      const qid = rec.wikidataId?.split("/").pop();
      const enrich = qid ? wikiMap.get(qid) : undefined;
      if (enrich) {
        rec.logoSourceUrl = rec.logoSourceUrl ?? enrich.logoUrl;
        rec.website = rec.website ?? enrich.website;
      }
    }
  }

  const [existingRows, domainRows, overrideRows] = await Promise.all([
    db.select().from(schema.campuses),
    db.select().from(schema.campusDomains),
    db.select().from(schema.campusOverrides),
  ]);

  const overrideFieldsByCampus = new Map<string, Set<string>>();
  for (const ov of overrideRows) {
    const set = overrideFieldsByCampus.get(ov.campusId) ?? new Set<string>();
    set.add(ov.field);
    overrideFieldsByCampus.set(ov.campusId, set);
  }

  const domainsByCampus = new Map<string, string[]>();
  for (const d of domainRows) {
    const arr = domainsByCampus.get(d.campusId) ?? [];
    arr.push(d.domain);
    domainsByCampus.set(d.campusId, arr);
  }

  const existingTargets: ExistingCampusTarget[] = existingRows.map((c) => ({
    id: c.id,
    name: c.name,
    countryCode: c.countryCode,
    rorId: c.rorId,
    domains: domainsByCampus.get(c.id) ?? [],
  }));
  const takenSlugs = new Set(existingRows.map((c) => c.slug));

  let newCount = 0;
  let changedCount = 0;
  let conflictCount = 0;

  for (const rec of records) {
    const decision = matchStagingRecord(rec, existingTargets);
    if (opts.dryRun) {
      if (decision.matched) changedCount += 1;
      else if (decision.queueForReview) conflictCount += 1;
      else newCount += 1;
      continue;
    }

    const stagingId = uuidv7();
    await db
      .insert(schema.stagingCampuses)
      .values({
        id: stagingId,
        source: rec.source,
        externalId: rec.externalId,
        rawName: rec.name,
        countryCode: rec.countryCode,
        city: rec.city ?? null,
        domains: rec.domains,
        payload: rec,
      })
      .onConflictDoNothing();

    if (decision.matched) {
      const protectedFields = overrideFieldsByCampus.get(decision.campusId) ?? new Set<string>();
      const patch: Partial<typeof schema.campuses.$inferInsert> = { updatedAt: new Date() };
      if (!protectedFields.has("website") && rec.website) patch.website = rec.website;
      if (!protectedFields.has("city") && rec.city) patch.city = rec.city;
      if (rec.rorId) patch.rorId = rec.rorId;
      if (rec.openalexId) patch.openalexId = rec.openalexId;
      if (rec.wikidataId) patch.wikidataId = rec.wikidataId;
      if (rec.aisheCode) patch.aisheCode = rec.aisheCode;

      await db.update(schema.campuses).set(patch).where(eq(schema.campuses.id, decision.campusId));

      for (const dom of rec.domains) {
        await db
          .insert(schema.campusDomains)
          .values({
            domain: dom,
            campusId: decision.campusId,
            kind: "student",
            status: "active",
            source: rec.source,
          })
          .onConflictDoNothing();
      }
      changedCount += 1;
    } else if (decision.queueForReview) {
      await db.insert(schema.campusFuzzyQueue).values({
        id: uuidv7(),
        stagingId,
        candidateCampusId: decision.candidateCampusId,
        similarity: decision.similarity,
        status: "pending",
      });
      conflictCount += 1;
    } else {
      const id = uuidv7();
      const slug = resolveUniqueCampusSlug(rec.name, rec.city, rec.countryCode, takenSlugs);
      takenSlugs.add(slug);

      await db.insert(schema.campuses).values({
        id,
        slug,
        name: rec.name,
        shortName: rec.shortName ?? null,
        aliases: rec.aliases,
        type: rec.type,
        countryCode: rec.countryCode,
        region: rec.region ?? null,
        city: rec.city ?? null,
        lat: rec.lat ?? null,
        lng: rec.lng ?? null,
        website: rec.website ?? null,
        rorId: rec.rorId ?? null,
        openalexId: rec.openalexId ?? null,
        wikidataId: rec.wikidataId ?? null,
        aisheCode: rec.aisheCode ?? null,
        status: "seeded",
        memberCount: 0,
      });

      for (const dom of rec.domains) {
        await db
          .insert(schema.campusDomains)
          .values({
            domain: dom,
            campusId: id,
            kind: "student",
            status: "active",
            source: rec.source,
          })
          .onConflictDoNothing();
      }

      existingTargets.push({
        id,
        name: rec.name,
        countryCode: rec.countryCode,
        rorId: rec.rorId ?? null,
        domains: rec.domains,
      });
      newCount += 1;
    }
  }

  await db.insert(schema.campusImportRuns).values({
    id: uuidv7(),
    source: opts.source,
    mode: opts.dryRun ? "dry_run" : "applied",
    rawArchiveKey,
    summary: { newCount, changedCount, conflictCount },
    actorId: opts.actorId ?? "01937f54-2000-7000-8000-000000000001",
  });

  return { newCount, changedCount, conflictCount, rawArchiveKey };
}
