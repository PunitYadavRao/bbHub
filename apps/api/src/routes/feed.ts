import { CACHE_HEADERS } from "@bbhub/config";
import { feedQuerySchema } from "@bbhub/contracts";
import { getDb, schema } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { toCampusSummary, toPostCardDto } from "../lib/dto.js";
import type { ApiEnv } from "../lib/middleware.js";
import { getHotStore } from "../lib/store.js";
import { visibleToViewer } from "../lib/visibility.js";

export const feedRoute = new Hono<ApiEnv>();

feedRoute.get("/", zValidator("query", feedQuerySchema), async (c) => {
  const query = c.req.valid("query");
  const db = getDb();

  let targetCampus = null;
  if (query.scope === "campus" && query.campusSlug) {
    const [campusRow] = await db
      .select()
      .from(schema.campuses)
      .where(and(eq(schema.campuses.slug, query.campusSlug), ne(schema.campuses.status, "hidden")))
      .limit(1);

    if (!campusRow) return c.json({ error: "Campus not found" }, 404);
    targetCampus = campusRow;
  }

  const conditions = [
    eq(schema.posts.status, "visible"),
    visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
  ];

  if (targetCampus) {
    conditions.push(eq(schema.posts.campusId, targetCampus.id));
  } else if (query.scope === "country" && query.country) {
    conditions.push(eq(schema.campuses.countryCode, query.country.toUpperCase()));
  } else if (query.scope === "city" && query.country && query.city) {
    conditions.push(eq(schema.campuses.countryCode, query.country.toUpperCase()));
    conditions.push(sql`lower(${schema.campuses.city}) = lower(${query.city})`);
  } else {
    conditions.push(eq(schema.campuses.status, "live"));
  }

  if (query.moduleKey) {
    conditions.push(eq(schema.posts.moduleKey, query.moduleKey));
  }

  if (query.q) {
    const like = `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(
      or(
        sql`coalesce(${schema.posts.title}, '') ILIKE ${like}`,
        sql`${schema.posts.body} ILIKE ${like}`,
      )!,
    );
  }

  if (query.sort === "today") {
    const tz = targetCampus?.tz ?? "Asia/Kolkata";
    conditions.push(
      gte(
        schema.posts.createdAt,
        sql`(date_trunc('day', now() AT TIME ZONE ${tz}) AT TIME ZONE ${tz})`,
      ),
    );
  }

  if (query.cursor) {
    if (query.sort === "latest") {
      conditions.push(lt(schema.posts.id, query.cursor));
    } else {
      const [hotStr, cursorId] = query.cursor.split(":");
      const cursorHot = Number(hotStr);
      if (Number.isFinite(cursorHot) && cursorId) {
        conditions.push(
          or(
            lt(schema.posts.hot, cursorHot),
            and(eq(schema.posts.hot, cursorHot), lt(schema.posts.id, cursorId)),
          )!,
        );
      }
    }
  }

  const orderBy =
    query.sort === "latest"
      ? [desc(schema.posts.id)]
      : query.sort === "top"
        ? [desc(sql`${schema.posts.up} - ${schema.posts.down}`), desc(schema.posts.id)]
        : [desc(schema.posts.hot), desc(schema.posts.id)];

  const store = getHotStore();
  let redisHotIds: string[] = [];
  if (
    query.sort === "hot" &&
    !query.cursor &&
    !query.moduleKey &&
    !query.q &&
    query.scope !== "city"
  ) {
    const scopeKey = targetCampus
      ? `hot:c:${targetCampus.id}`
      : query.scope === "country" && query.country
        ? `hot:cc:${query.country.toUpperCase()}`
        : "hot:global";
    redisHotIds = await store.zrevrangeHot(scopeKey, query.limit + 1);
  }

  let rows;
  if (redisHotIds.length > 0) {
    const unordered = await db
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
      .where(and(...conditions, inArray(schema.posts.id, redisHotIds)));

    const byId = new Map(unordered.map((r) => [r.id, r]));
    rows = redisHotIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  } else {
    rows = await db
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
      .where(and(...conditions))
      .orderBy(...orderBy)
      .limit(query.limit + 1);
  }

  const hasMore = rows.length > query.limit;
  const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
  const postIds = pageRows.map((r) => r.id);

  const mediaRows =
    postIds.length > 0
      ? await db
          .select()
          .from(schema.postMedia)
          .where(
            and(inArray(schema.postMedia.postId, postIds), eq(schema.postMedia.status, "ready")),
          )
      : [];

  const mediaByPost = new Map<string, typeof mediaRows>();
  for (const m of mediaRows) {
    const list = mediaByPost.get(m.postId) ?? [];
    list.push(m);
    mediaByPost.set(m.postId, list);
  }

  const last = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && last ? (query.sort === "latest" ? last.id : `${last.hot}:${last.id}`) : null;

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({
    campus: targetCampus ? toCampusSummary(targetCampus) : null,
    posts: pageRows.map((r) => toPostCardDto(r, mediaByPost.get(r.id) ?? [])),
    nextCursor,
  });
});
