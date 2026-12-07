import {
  domainMatchesAllowed,
  getRegistrableDomain,
  isBlockedPersonalOrDisposableDomain,
} from "@bbhub/auth";
import { CACHE_HEADERS } from "@bbhub/config";
import {
  type CampusStats,
  campusSearchQuerySchema,
  suggestCampusInputSchema,
} from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { ALL_MODULES } from "@bbhub/modules";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { toCampusSummary, toPostCardDto } from "../lib/dto.js";
import type { ApiEnv } from "../lib/middleware.js";
import { visibleToViewer } from "../lib/visibility.js";

export const campusesRoute = new Hono<ApiEnv>();

/** Type-ahead search over campus names, short names, aliases using pg_trgm + unaccent */
campusesRoute.get("/search", zValidator("query", campusSearchQuerySchema), async (c) => {
  const { q, country, limit } = c.req.valid("query");
  const db = getDb();

  const conditions = [ne(schema.campuses.status, "hidden")];
  if (country) {
    conditions.push(eq(schema.campuses.countryCode, country.toUpperCase()));
  }

  let rows;
  if (q.length > 0) {
    const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    rows = await db
      .select()
      .from(schema.campuses)
      .where(
        and(
          ...conditions,
          sql`(
            unaccent(${schema.campuses.name}) ILIKE unaccent(${pattern})
            OR coalesce(${schema.campuses.shortName}, '') ILIKE ${pattern}
            OR array_to_string(${schema.campuses.aliases}, ' ') ILIKE ${pattern}
            OR coalesce(${schema.campuses.city}, '') ILIKE ${pattern}
            OR similarity(${schema.campuses.name}, ${q}) > 0.2
          )`,
        ),
      )
      .orderBy(
        desc(sql`similarity(${schema.campuses.name}, ${q})`),
        desc(schema.campuses.memberCount),
      )
      .limit(limit);
  } else {
    rows = await db
      .select()
      .from(schema.campuses)
      .where(and(...conditions))
      .orderBy(desc(schema.campuses.memberCount), schema.campuses.name)
      .limit(limit);
  }

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({ campuses: rows.map(toCampusSummary) });
});

/** Geography summary for /in, /in/delhi, /us, etc. */
campusesRoute.get("/geo/summary", async (c) => {
  const db = getDb();
  const countries = await db
    .select({
      countryCode: schema.campuses.countryCode,
      campusCount: sql<number>`count(*)::int`,
      liveCount: sql<number>`count(*) filter (where ${schema.campuses.status} = 'live')::int`,
      memberCount: sql<number>`coalesce(sum(${schema.campuses.memberCount}), 0)::int`,
    })
    .from(schema.campuses)
    .where(ne(schema.campuses.status, "hidden"))
    .groupBy(schema.campuses.countryCode)
    .orderBy(desc(sql`sum(${schema.campuses.memberCount})`));

  const cities = await db
    .select({
      countryCode: schema.campuses.countryCode,
      city: schema.campuses.city,
      campusCount: sql<number>`count(*)::int`,
    })
    .from(schema.campuses)
    .where(and(ne(schema.campuses.status, "hidden"), sql`${schema.campuses.city} IS NOT NULL`))
    .groupBy(schema.campuses.countryCode, schema.campuses.city)
    .orderBy(desc(sql`count(*)`))
    .limit(40);

  c.header("Cache-Control", CACHE_HEADERS.campusMeta);
  return c.json({ countries, cities });
});

/** Check email domain hint live as student types in the join modal */
campusesRoute.get("/domain-check", async (c) => {
  const rawEmailOrDomain = (c.req.query("domain") ?? "").trim().toLowerCase();
  const domain = rawEmailOrDomain.includes("@")
    ? (rawEmailOrDomain.split("@")[1] ?? "")
    : rawEmailOrDomain;

  if (!domain || !domain.includes(".")) {
    return c.json({ matched: false, blocked: false, campus: null });
  }

  if (isBlockedPersonalOrDisposableDomain(domain)) {
    return c.json({
      matched: false,
      blocked: true,
      reason: "Personal and disposable email providers cannot verify campus membership.",
      campus: null,
    });
  }

  const db = getDb();
  const activeDomains = await db
    .select({
      domain: schema.campusDomains.domain,
      kind: schema.campusDomains.kind,
      status: schema.campusDomains.status,
      campus: schema.campuses,
    })
    .from(schema.campusDomains)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.campusDomains.campusId))
    .where(eq(schema.campusDomains.status, "active"));

  const reg = getRegistrableDomain(domain);
  const match = activeDomains.find(
    (row) => domainMatchesAllowed(domain, row.domain) || (reg && row.domain === reg),
  );

  if (!match) {
    return c.json({ matched: false, blocked: false, campus: null });
  }

  return c.json({
    matched: true,
    blocked: false,
    kind: match.kind,
    campus: toCampusSummary(match.campus),
  });
});

/** Paginated sitemap shard endpoint covering all 32k+ campus & Q&A routes */
campusesRoute.get("/sitemap", async (c) => {
  const offset = Math.max(0, Number(c.req.query("offset") ?? "0") || 0);
  const limit = Math.min(10_000, Math.max(1, Number(c.req.query("limit") ?? "10000") || 10_000));
  const db = getDb();

  const [countRow, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(schema.campuses)
      .where(ne(schema.campuses.status, "hidden")),
    db
      .select({
        slug: schema.campuses.slug,
        status: schema.campuses.status,
        updatedAt: schema.campuses.updatedAt,
      })
      .from(schema.campuses)
      .where(ne(schema.campuses.status, "hidden"))
      .orderBy(schema.campuses.id)
      .limit(limit)
      .offset(offset),
  ]);

  c.header("Cache-Control", CACHE_HEADERS.campusMeta);
  return c.json({
    total: countRow[0]?.total ?? 0,
    campuses: rows.map((r) => ({
      slug: r.slug,
      status: r.status,
      updatedAt: r.updatedAt.toISOString(),
    })),
  });
});

/** Campus detail by slug with campus_overrides applied on read */
campusesRoute.get("/:slug", async (c) => {
  const slug = c.req.param("slug");
  const db = getDb();

  const [row] = await db
    .select()
    .from(schema.campuses)
    .where(and(eq(schema.campuses.slug, slug), ne(schema.campuses.status, "hidden")))
    .limit(1);

  if (!row) {
    return c.json({ error: "Campus not found" }, 404);
  }

  const [overrides, domains, moduleRows] = await Promise.all([
    db.select().from(schema.campusOverrides).where(eq(schema.campusOverrides.campusId, row.id)),
    db.select().from(schema.campusDomains).where(eq(schema.campusDomains.campusId, row.id)),
    db.select().from(schema.campusModules).where(eq(schema.campusModules.campusId, row.id)),
  ]);

  const merged = { ...row } as Record<string, unknown>;
  for (const ov of overrides) {
    if (ov.field in merged) {
      merged[ov.field] = ov.value;
    }
  }

  const moduleMap = new Map(moduleRows.map((m) => [m.moduleKey, m]));
  const modules = ALL_MODULES.map((def) => {
    const existing = moduleMap.get(def.key);
    return {
      key: def.key,
      enabled: existing ? existing.enabled : row.status === "live",
      config: existing?.config ?? def.defaultConfig,
    };
  });

  c.header("Cache-Control", CACHE_HEADERS.campusMeta);
  return c.json({
    campus: {
      ...toCampusSummary(merged as typeof row),
      domains: domains.map((d) => ({
        domain: d.domain,
        kind: d.kind,
        status: d.status,
      })),
      modules,
    },
  });
});

/** Headline counts for a campus: verified students and posts made today. */
campusesRoute.get("/:slug/stats", async (c) => {
  const slug = c.req.param("slug");
  const db = getDb();
  const [campus] = await db
    .select({ id: schema.campuses.id, tz: schema.campuses.tz })
    .from(schema.campuses)
    .where(and(eq(schema.campuses.slug, slug), ne(schema.campuses.status, "hidden")))
    .limit(1);
  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const tz = campus.tz ?? "Asia/Kolkata";
  const [[students], [postsToday]] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.campusId, campus.id),
          eq(schema.memberships.kind, "student"),
          sql`${schema.memberships.expiresAt} > now()`,
        ),
      ),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.posts)
      .where(
        and(
          eq(schema.posts.campusId, campus.id),
          eq(schema.posts.status, "visible"),
          sql`${schema.posts.createdAt} >= (date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})`,
        ),
      ),
  ]);

  c.header("Cache-Control", CACHE_HEADERS.stats);
  return c.json({
    studentsCount: students?.n ?? 0,
    postsTodayCount: postsToday?.n ?? 0,
  } satisfies CampusStats);
});

/** Top 10 Today or archived snapshot */
campusesRoute.get("/:slug/top/:date", async (c) => {
  const slug = c.req.param("slug");
  const date = c.req.param("date");
  const db = getDb();

  const [campus] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.slug, slug))
    .limit(1);

  if (!campus) return c.json({ error: "Campus not found" }, 404);

  const [snapshot] = await db
    .select()
    .from(schema.top10Snapshots)
    .where(and(eq(schema.top10Snapshots.campusId, campus.id), eq(schema.top10Snapshots.date, date)))
    .limit(1);

  const rows = await db
    .select({
      id: schema.posts.id,
      campusId: schema.posts.campusId,
      campusSlug: schema.campuses.slug,
      campusName: schema.campuses.name,
      authorId: schema.posts.authorId,
      authorHandle: schema.users.handle,
      authorRole: schema.users.role,
      authorIsOfficial: schema.users.isOfficial,
      asHandle: schema.posts.asHandle,
      kind: schema.posts.kind,
      moduleKey: schema.posts.moduleKey,
      title: schema.posts.title,
      body: schema.posts.body,
      pollOptions: schema.posts.pollOptions,
      up: schema.posts.up,
      down: schema.posts.down,
      hot: schema.posts.hot,
      commentCount: schema.posts.commentCount,
      status: schema.posts.status,
      createdAt: schema.posts.createdAt,
    })
    .from(schema.posts)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.posts.campusId))
    .innerJoin(schema.users, eq(schema.users.id, schema.posts.authorId))
    .where(
      snapshot && snapshot.postIds.length > 0
        ? and(
            eq(schema.posts.campusId, campus.id),
            eq(schema.posts.status, "visible"),
            visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
            inArray(schema.posts.id, snapshot.postIds),
          )
        : and(
            eq(schema.posts.campusId, campus.id),
            eq(schema.posts.status, "visible"),
            visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
          ),
    )
    .orderBy(desc(sql`${schema.posts.up} - ${schema.posts.down}`), desc(schema.posts.hot))
    .limit(10);

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({
    campus: toCampusSummary(campus),
    date,
    archived: Boolean(snapshot),
    posts: rows.map((r) => toPostCardDto(r)),
  });
});

/** "Can't find your college?" public suggestion landing in staging + review queue */
campusesRoute.post("/suggest", zValidator("json", suggestCampusInputSchema), async (c) => {
  const input = c.req.valid("json");
  if (isBlockedPersonalOrDisposableDomain(input.emailDomain)) {
    return c.json(
      { error: "Please provide an official college domain, not a personal email." },
      400,
    );
  }

  const db = getDb();
  const stagingId = uuidv7();
  await db
    .insert(schema.stagingCampuses)
    .values({
      id: stagingId,
      source: "user_submission",
      externalId: `sub-${stagingId}`,
      rawName: input.name,
      countryCode: input.countryCode,
      city: input.city,
      domains: [input.emailDomain],
      payload: input,
    })
    .onConflictDoNothing();

  await db.insert(schema.campusFuzzyQueue).values({
    id: uuidv7(),
    stagingId,
    candidateCampusId: null,
    similarity: 0,
    status: "pending",
  });

  return c.json(
    { ok: true, message: "Submitted for fast review. Thanks for adding your campus!" },
    201,
  );
});
