import { CACHE_HEADERS } from "@bbhub/config";
import { meStateQuerySchema } from "@bbhub/contracts";
import { getDb, schema } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { toPostCardDto } from "../lib/dto.js";
import { type ApiEnv, requireVerified, SESSION_COOKIE_NAME } from "../lib/middleware.js";
import { visibleToViewer } from "../lib/visibility.js";
import { deleteCookie } from "hono/cookie";

export const meRoute = new Hono<ApiEnv>();

/** Thin personalized overlay: keeps feeds edge-cacheable while loading own votes & memberships */
meRoute.get("/state", zValidator("query", meStateQuerySchema), async (c) => {
  const actor = c.get("actor");
  c.header("Cache-Control", CACHE_HEADERS.privateNoStore);

  if (!actor) {
    return c.json({ authenticated: false, user: null, votes: {}, polls: {}, reported: [] });
  }

  const rawIds = c.req.valid("query").ids ?? "";
  const ids = rawIds
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[0-9a-f-]{36}$/i.test(s))
    .slice(0, 100);

  const votesMap: Record<string, number> = {};
  const pollsMap: Record<string, string> = {};
  const reported: string[] = [];
  if (ids.length > 0) {
    const db = getDb();
    const [voteRows, pollRows, reportRows] = await Promise.all([
      db
        .select({ targetId: schema.votes.targetId, value: schema.votes.value })
        .from(schema.votes)
        .where(
          and(
            eq(schema.votes.userId, actor.userId),
            eq(schema.votes.targetType, "post"),
            inArray(schema.votes.targetId, ids),
          ),
        ),
      db
        .select({
          targetId: schema.votes.targetId,
          value: schema.votes.value,
          pollOptions: schema.posts.pollOptions,
        })
        .from(schema.votes)
        .innerJoin(schema.posts, eq(schema.posts.id, schema.votes.targetId))
        .where(
          and(
            eq(schema.votes.userId, actor.userId),
            eq(schema.votes.targetType, "poll"),
            inArray(schema.votes.targetId, ids),
          ),
        ),
      db
        .selectDistinct({ targetId: schema.reports.targetId })
        .from(schema.reports)
        .where(
          and(
            eq(schema.reports.reporterId, actor.userId),
            eq(schema.reports.targetType, "post"),
            inArray(schema.reports.targetId, ids),
          ),
        ),
    ]);
    for (const v of voteRows) {
      votesMap[v.targetId] = v.value;
    }
    // A poll answer is stored as the chosen option's position, counted from 1.
    for (const row of pollRows) {
      const option = row.pollOptions?.[row.value - 1];
      if (option) pollsMap[row.targetId] = option.id;
    }
    for (const row of reportRows) reported.push(row.targetId);
  }

  const badges: string[] = [];
  if (actor.memberships.length > 0) badges.push(`Verified · ${actor.memberships[0]!.campusName}`);
  if (actor.role === "campus_mod") badges.push("Campus mod");

  return c.json({
    authenticated: true,
    user: {
      id: actor.userId,
      handle: actor.handle,
      role: actor.role,
      status: actor.status,
      trustLevel: actor.trustLevel,
      karma: actor.karma,
      badges,
      memberships: actor.memberships.map((m) => ({
        campusId: m.campusId,
        campusSlug: m.campusSlug,
        campusName: m.campusName,
        method: m.method,
        kind: m.kind,
        isPrimary: m.isPrimary,
      })),
    },
    votes: votesMap,
    polls: pollsMap,
    reported,
  });
});

/** Public handle profile: shows ONLY handle posts, never alias posts */
meRoute.get("/profile/:handle", async (c) => {
  const handle = c.req.param("handle").replace(/^@/, "").toLowerCase();
  const db = getDb();

  const [user] = await db
    .select({
      id: schema.users.id,
      handle: schema.users.handle,
      karma: schema.users.karma,
      role: schema.users.role,
      isOfficial: schema.users.isOfficial,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.handle, handle))
    .limit(1);

  if (!user) return c.json({ error: "Profile not found" }, 404);

  const [memberships, handlePosts] = await Promise.all([
    db
      .select({
        campusName: schema.campuses.name,
        campusSlug: schema.campuses.slug,
        method: schema.memberships.method,
        kind: schema.memberships.kind,
      })
      .from(schema.memberships)
      .innerJoin(schema.campuses, eq(schema.campuses.id, schema.memberships.campusId))
      .where(eq(schema.memberships.userId, user.id)),
    db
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
        and(
          eq(schema.posts.authorId, user.id),
          eq(schema.posts.asHandle, true),
          eq(schema.posts.status, "visible"),
          visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
        ),
      )
      .orderBy(desc(schema.posts.createdAt))
      .limit(40),
  ]);

  c.header("Cache-Control", CACHE_HEADERS.post);
  return c.json({
    profile: {
      handle: user.handle,
      karma: user.karma,
      isOfficial: user.isOfficial,
      isMod: user.role === "campus_mod",
      campuses: memberships,
      joinedAt: user.createdAt.toISOString(),
    },
    posts: handlePosts.map((p) => toPostCardDto(p)),
  });
});

/** DPDP Act 2023 data export */
meRoute.get("/export", requireVerified, async (c) => {
  const actor = c.get("actor")!;
  const db = getDb();
  const [myPosts, myComments] = await Promise.all([
    db
      .select({
        id: schema.posts.id,
        campusId: schema.posts.campusId,
        kind: schema.posts.kind,
        title: schema.posts.title,
        body: schema.posts.body,
        createdAt: schema.posts.createdAt,
      })
      .from(schema.posts)
      .where(eq(schema.posts.authorId, actor.userId)),
    db
      .select({
        id: schema.comments.id,
        postId: schema.comments.postId,
        body: schema.comments.body,
        createdAt: schema.comments.createdAt,
      })
      .from(schema.comments)
      .where(eq(schema.comments.authorId, actor.userId)),
  ]);

  return c.json({
    exportedAt: new Date().toISOString(),
    user: {
      id: actor.userId,
      handle: actor.handle,
      karma: actor.karma,
      trustLevel: actor.trustLevel,
      memberships: actor.memberships,
    },
    posts: myPosts,
    comments: myComments,
  });
});

/** DPDP Act 2023 account deletion: remove or anonymize posts to [deleted] */
meRoute.delete(
  "/account",
  requireVerified,
  zValidator("json", z.object({ mode: z.enum(["anonymize", "remove"]).default("anonymize") })),
  async (c) => {
    const actor = c.get("actor")!;
    const { mode } = c.req.valid("json");
    const db = getDb();

    if (mode === "remove") {
      await db
        .update(schema.posts)
        .set({ status: "removed", body: "[deleted]", title: "[deleted]" })
        .where(eq(schema.posts.authorId, actor.userId));
    } else {
      await db
        .update(schema.posts)
        .set({ asHandle: false })
        .where(eq(schema.posts.authorId, actor.userId));
    }

    await db.delete(schema.sessions).where(eq(schema.sessions.userId, actor.userId));
    await db
      .update(schema.users)
      .set({ handle: null, status: "banned", updatedAt: new Date() })
      .where(eq(schema.users.id, actor.userId));

    deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
    return c.json({ ok: true });
  },
);

/** Security setting: revoke every active session for the current user */
meRoute.post("/revoke-sessions", requireVerified, async (c) => {
  const actor = c.get("actor")!;
  const db = getDb();
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, actor.userId));
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
  return c.json({ ok: true });
});
