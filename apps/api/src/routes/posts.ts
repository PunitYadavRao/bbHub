import { threadAlias, verifyTurnstileToken } from "@bbhub/auth";
import { CACHE_HEADERS, getTrustConfig, RANKING_CONFIG } from "@bbhub/config";
import { createPostInputSchema } from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { computeDuplicateTextHash } from "@bbhub/moderation";
import { computeHotScore } from "@bbhub/ranking";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getSecrets, toPostCardDto } from "../lib/dto.js";
import { type ApiEnv, assertCampusMember, requireVerified } from "../lib/middleware.js";
import {
  initialModerationState,
  moderateText,
  moderationFlags,
  recordModelDecision,
} from "../lib/moderate.js";
import { getHotStore } from "../lib/store.js";
import { visibleToViewer } from "../lib/visibility.js";

export const postsRoute = new Hono<ApiEnv>();

postsRoute.post("/", requireVerified, zValidator("json", createPostInputSchema), async (c) => {
  const actor = c.get("actor")!;
  const input = c.req.valid("json");
  const secrets = getSecrets();
  const store = getHotStore();

  const turnstile = await verifyTurnstileToken({
    token: input.turnstileToken,
    secretKey: secrets.turnstileSecret,
  });
  if (!turnstile.ok) {
    return c.json({ error: turnstile.error ?? "Bot check failed" }, 400);
  }

  const membership = assertCampusMember(actor, input.campusId);
  if (!membership) {
    return c.json({ error: "You must verify membership of this campus before posting." }, 403);
  }

  const trust = getTrustConfig(actor.trustLevel);

  // Rate limits by trust level (tighter during 7-day vouch restriction)
  const dailyLimit =
    membership.vouchRestrictedUntil && membership.vouchRestrictedUntil > new Date()
      ? 2
      : trust.postsPerDay;
  const postsToday = await store.incrWindow(`rl:posts:${actor.userId}`, 86400);
  if (postsToday > dailyLimit) {
    return c.json({ error: `Daily post limit (${dailyLimit}) reached for your trust level.` }, 429);
  }

  // Photo uploads are turned off across the site.
  if (input.mediaIds.length > 0 || input.kind === "image") {
    return c.json({ error: "Photo uploads are turned off." }, 400);
  }

  // Link restriction for trust 0
  if (!trust.linksAllowed && /https?:\/\//i.test(`${input.title ?? ""} ${input.body}`)) {
    return c.json({ error: "External links unlock at trust level 1." }, 403);
  }

  const db = getDb();

  // Idempotency key prevents double-tap duplicate posts
  const [existing] = await db
    .select({ id: schema.posts.id })
    .from(schema.posts)
    .where(
      and(
        eq(schema.posts.authorId, actor.userId),
        eq(schema.posts.idempotencyKey, input.idempotencyKey),
      ),
    )
    .limit(1);

  if (existing) {
    return c.json({ ok: true, postId: existing.id, deduplicated: true });
  }

  // Duplicate-text flood guard
  const dupHash = computeDuplicateTextHash(input.body);
  const dupSeen = await store.incrWindow(`dup:post:${actor.userId}:${dupHash}`, 600);
  if (dupSeen > 1) {
    return c.json({ error: "Duplicate post detected. Wait before posting the same text." }, 409);
  }

  // moderate(): local rules, plus OpenAI omni-moderation when a key is configured
  const mod = await moderateText(
    `${input.title ?? ""}\n${input.body}${input.pollOptions ? `\n${input.pollOptions.join("\n")}` : ""}`.trim(),
  );

  const postId = uuidv7();
  const createdAt = new Date();
  const initialHot = computeHotScore({
    netWeightedVotes: 1,
    distinctCommenters: 0,
    createdAtSec: Math.floor(createdAt.getTime() / 1000),
  });

  const initial = initialModerationState(mod, createdAt);
  const initialStatus = initial.status;
  const pollOptions =
    input.kind === "poll" && input.pollOptions
      ? input.pollOptions.map((label, idx) => ({
          id: `opt-${idx + 1}`,
          label,
          votes: 0,
        }))
      : null;

  await db.insert(schema.posts).values({
    id: postId,
    campusId: input.campusId,
    authorId: actor.userId,
    asHandle: input.asHandle && Boolean(actor.handle),
    kind: input.kind,
    moduleKey: input.moduleKey ?? null,
    title: input.title ?? null,
    body: input.body,
    pollOptions,
    mediaCount: 0,
    up: 1,
    down: 0,
    hot: initialHot,
    commentCount: 0,
    status: initialStatus,
    moderationStatus: initial.moderationStatus,
    hiddenAt: initial.hiddenAt,
    moderationFlags: moderationFlags(mod),
    idempotencyKey: input.idempotencyKey,
    createdAt,
  });
  await recordModelDecision(db, mod, {
    campusId: input.campusId,
    targetType: "post",
    targetId: postId,
  });

  const [campusRow] = await db
    .select({
      countryCode: schema.campuses.countryCode,
      slug: schema.campuses.slug,
      name: schema.campuses.name,
    })
    .from(schema.campuses)
    .where(eq(schema.campuses.id, input.campusId))
    .limit(1);

  if (initialStatus === "visible") {
    const countryHot = computeHotScore({
      netWeightedVotes: 1,
      distinctCommenters: 0,
      createdAtSec: Math.floor(createdAt.getTime() / 1000),
      halfLifeSec: RANKING_CONFIG.globalHalfLifeSec,
    });
    await Promise.all([
      store.zaddHot(`hot:c:${input.campusId}`, initialHot, postId),
      ...(campusRow
        ? [store.zaddHot(`hot:cc:${campusRow.countryCode.toUpperCase()}`, countryHot, postId)]
        : []),
      store.zaddHot("hot:global", countryHot, postId),
    ]);
  }

  return c.json(
    {
      ok: true,
      postId,
      status: initialStatus,
      heldReasons: mod.reasons,
      // The finished post, so the page can show it at once instead of refetching the feed.
      post: campusRow
        ? toPostCardDto({
            id: postId,
            campusId: input.campusId,
            campusSlug: campusRow.slug,
            campusName: campusRow.name,
            authorId: actor.userId,
            authorHandle: actor.handle,
            authorRole: actor.role,
            authorIsOfficial: false,
            asHandle: input.asHandle && Boolean(actor.handle),
            kind: input.kind,
            moduleKey: input.moduleKey ?? null,
            title: input.title ?? null,
            body: input.body,
            pollOptions,
            up: 1,
            down: 0,
            hot: initialHot,
            commentCount: 0,
            status: initialStatus,
            createdAt,
          })
        : null,
    },
    201,
  );
});

postsRoute.get("/:id", async (c) => {
  const postId = c.req.param("id");
  const viewerId = c.get("actor")?.userId;
  const db = getDb();
  const secrets = getSecrets();

  const [postRow] = await db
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
        eq(schema.posts.id, postId),
        eq(schema.posts.status, "visible"),
        visibleToViewer(schema.posts.authorId, viewerId),
      ),
    )
    .limit(1);

  if (!postRow) return c.json({ error: "Post not found" }, 404);

  const [mediaRows, commentRows, issueRows] = await Promise.all([
    db
      .select()
      .from(schema.postMedia)
      .where(and(eq(schema.postMedia.postId, postId), eq(schema.postMedia.status, "ready"))),
    db
      .select({
        id: schema.comments.id,
        postId: schema.comments.postId,
        parentId: schema.comments.parentId,
        authorId: schema.comments.authorId,
        authorHandle: schema.users.handle,
        asHandle: schema.comments.asHandle,
        body: schema.comments.body,
        up: schema.comments.up,
        down: schema.comments.down,
        depth: schema.comments.depth,
        createdAt: schema.comments.createdAt,
      })
      .from(schema.comments)
      .innerJoin(schema.users, eq(schema.users.id, schema.comments.authorId))
      .where(
        and(
          eq(schema.comments.postId, postId),
          eq(schema.comments.status, "visible"),
          visibleToViewer(schema.comments.authorId, viewerId),
        ),
      )
      .orderBy(asc(schema.comments.createdAt))
      .limit(300),
    postRow.kind === "issue"
      ? db
          .select()
          .from(schema.issueUpdates)
          .where(eq(schema.issueUpdates.postId, postId))
          .orderBy(asc(schema.issueUpdates.createdAt))
      : Promise.resolve([]),
  ]);

  const comments = commentRows.map((cm) => {
    const isOp = cm.authorId === postRow.authorId;
    const useHandle = cm.asHandle && Boolean(cm.authorHandle);
    return {
      id: cm.id,
      postId: cm.postId,
      parentId: cm.parentId,
      depth: cm.depth,
      asHandle: useHandle,
      authorLabel: useHandle
        ? `@${cm.authorHandle}`
        : threadAlias(cm.authorId, postRow.id, secrets.aliasSecret),
      isOp,
      body: cm.body,
      up: cm.up,
      down: cm.down,
      createdAt: cm.createdAt.toISOString(),
    };
  });

  c.header("Cache-Control", CACHE_HEADERS.post);
  return c.json({
    post: toPostCardDto(postRow, mediaRows),
    comments,
    issueUpdates: issueRows,
  });
});

postsRoute.post(
  "/:id/poll-vote",
  requireVerified,
  zValidator("json", z.object({ optionId: z.string().min(1).max(32) })),
  async (c) => {
    const postId = c.req.param("id");
    const { optionId } = c.req.valid("json");
    const actor = c.get("actor")!;
    const db = getDb();

    const [found] = await db
      .select({ campusId: schema.posts.campusId, pollOptions: schema.posts.pollOptions })
      .from(schema.posts)
      .where(and(eq(schema.posts.id, postId), eq(schema.posts.kind, "poll")))
      .limit(1);

    if (!found || !found.pollOptions) {
      return c.json({ error: "Poll not found" }, 404);
    }
    if (!assertCampusMember(actor, found.campusId)) {
      return c.json({ error: "Only members of this campus can vote on this poll." }, 403);
    }
    if (!found.pollOptions.some((opt) => opt.id === optionId)) {
      return c.json({ error: "That option is not in this poll." }, 400);
    }

    // One answer per person, which they can change. It is kept in the votes table as the
    // chosen option's position (from 1), and the post row is locked so counts never race.
    const result = await db.transaction(async (tx) => {
      const [post] = await tx
        .select({ pollOptions: schema.posts.pollOptions })
        .from(schema.posts)
        .where(eq(schema.posts.id, postId))
        .for("update");
      const options = post?.pollOptions;
      if (!options) return null;

      const where = and(
        eq(schema.votes.userId, actor.userId),
        eq(schema.votes.targetType, "poll"),
        eq(schema.votes.targetId, postId),
      );
      const [prev] = await tx.select({ value: schema.votes.value }).from(schema.votes).where(where);
      const prevId = prev ? options[prev.value - 1]?.id : undefined;
      if (prevId === optionId) return options;

      const updated = options.map((opt) => {
        if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
        if (opt.id === prevId) return { ...opt, votes: Math.max(0, opt.votes - 1) };
        return opt;
      });
      const position = options.findIndex((opt) => opt.id === optionId) + 1;
      await tx
        .insert(schema.votes)
        .values({
          userId: actor.userId,
          targetType: "poll",
          targetId: postId,
          value: position,
          weight: 0,
        })
        .onConflictDoUpdate({
          target: [schema.votes.userId, schema.votes.targetType, schema.votes.targetId],
          set: { value: position },
        });
      await tx
        .update(schema.posts)
        .set({ pollOptions: updated })
        .where(eq(schema.posts.id, postId));
      return updated;
    });

    if (!result) return c.json({ error: "Poll not found" }, 404);
    return c.json({ ok: true, pollOptions: result, myOption: optionId });
  },
);

postsRoute.delete("/:id", requireVerified, async (c) => {
  const postId = c.req.param("id");
  if (!postId) return c.json({ error: "Missing post id" }, 400);
  const actor = c.get("actor")!;
  const db = getDb();

  const [post] = await db.select().from(schema.posts).where(eq(schema.posts.id, postId)).limit(1);
  if (!post) return c.json({ error: "Post not found" }, 404);

  const isStaff = actor.role === "super_admin" || actor.role === "staff";
  if (post.authorId !== actor.userId && !isStaff) {
    return c.json({ error: "You can only delete your own posts." }, 403);
  }

  await db.update(schema.posts).set({ status: "removed" }).where(eq(schema.posts.id, postId));

  return c.json({ ok: true });
});

void RANKING_CONFIG;
void sql;
