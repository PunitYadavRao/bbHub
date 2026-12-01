import { getTrustConfig, RANKING_CONFIG } from "@bbhub/config";
import { voteInputSchema } from "@bbhub/contracts";
import { getDb, schema } from "@bbhub/db";
import { computeGlobalHotScore, computeHotScore, trustVoteWeight } from "@bbhub/ranking";
import { zValidator } from "@hono/zod-validator";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { type ApiEnv, assertCampusMember, requireVerified } from "../lib/middleware.js";
import { getHotStore } from "../lib/store.js";

export const votesRoute = new Hono<ApiEnv>();

votesRoute.post("/", requireVerified, zValidator("json", voteInputSchema), async (c) => {
  const actor = c.get("actor")!;
  const { targetType, targetId, value } = c.req.valid("json");
  const store = getHotStore();
  const trust = getTrustConfig(actor.trustLevel);

  const voteCount = await store.incrWindow(`rl:votes:${actor.userId}`, 3600);
  if (voteCount > trust.votesPerHour) {
    return c.json({ error: "Hourly vote limit reached." }, 429);
  }

  const db = getDb();

  if (targetType === "post") {
    const [post] = await db
      .select()
      .from(schema.posts)
      .where(eq(schema.posts.id, targetId))
      .limit(1);

    if (!post) return c.json({ error: "Post not found" }, 404);
    const membership = assertCampusMember(actor, post.campusId);
    if (!membership) {
      return c.json({ error: "Only verified members of this campus can vote here." }, 403);
    }

    // Votes on your own post carry zero weight
    const isOwn = post.authorId === actor.userId;
    const isVouchRestricted =
      Boolean(membership.vouchRestrictedUntil) && membership.vouchRestrictedUntil! > new Date();
    const weight = isOwn ? 0 : trustVoteWeight(actor.trustLevel, isVouchRestricted);

    const [prev] = await db
      .select()
      .from(schema.votes)
      .where(
        and(
          eq(schema.votes.userId, actor.userId),
          eq(schema.votes.targetType, "post"),
          eq(schema.votes.targetId, targetId),
        ),
      )
      .limit(1);

    const prevVal = prev?.value ?? 0;
    const upDelta = (value === 1 ? 1 : 0) - (prevVal === 1 ? 1 : 0);
    const downDelta = (value === -1 ? 1 : 0) - (prevVal === -1 ? 1 : 0);

    if (value === 0) {
      if (prev) {
        await db
          .delete(schema.votes)
          .where(
            and(
              eq(schema.votes.userId, actor.userId),
              eq(schema.votes.targetType, "post"),
              eq(schema.votes.targetId, targetId),
            ),
          );
      }
    } else if (prev) {
      await db
        .update(schema.votes)
        .set({ value, weight })
        .where(
          and(
            eq(schema.votes.userId, actor.userId),
            eq(schema.votes.targetType, "post"),
            eq(schema.votes.targetId, targetId),
          ),
        );
    } else {
      await db.insert(schema.votes).values({
        userId: actor.userId,
        targetType: "post",
        targetId,
        value,
        weight,
      });
    }

    const nextUp = Math.max(0, post.up + upDelta);
    const nextDown = Math.max(0, post.down + downDelta);
    const nextHot = computeHotScore({
      netWeightedVotes: nextUp - nextDown,
      distinctCommenters: post.commentCount,
      createdAtSec: Math.floor(post.createdAt.getTime() / 1000),
    });

    await db
      .update(schema.posts)
      .set({ up: nextUp, down: nextDown, hot: nextHot })
      .where(eq(schema.posts.id, post.id));

    const [campusRow] = await db
      .select({
        memberCount: schema.campuses.memberCount,
        countryCode: schema.campuses.countryCode,
      })
      .from(schema.campuses)
      .where(eq(schema.campuses.id, post.campusId))
      .limit(1);

    const countryHot = computeHotScore({
      netWeightedVotes: nextUp - nextDown,
      distinctCommenters: post.commentCount,
      createdAtSec: Math.floor(post.createdAt.getTime() / 1000),
      halfLifeSec: RANKING_CONFIG.globalHalfLifeSec,
    });

    const globalHot = computeGlobalHotScore({
      netWeightedVotes: nextUp - nextDown,
      distinctCommenters: post.commentCount,
      createdAtSec: Math.floor(post.createdAt.getTime() / 1000),
      activeCampusMembers: campusRow?.memberCount ?? 10,
      firstHourVotes: nextUp,
      isModerationClean: post.status === "visible" && !post.moderationFlags,
    });

    await Promise.all([
      store.zaddHot(`hot:c:${post.campusId}`, nextHot, post.id),
      ...(campusRow
        ? [store.zaddHot(`hot:cc:${campusRow.countryCode.toUpperCase()}`, countryHot, post.id)]
        : []),
      ...(globalHot !== null ? [store.zaddHot("hot:global", globalHot, post.id)] : []),
      store.incrWindow(`vote:delta:${post.id}`, 120),
    ]);

    if (!isOwn && (upDelta !== 0 || downDelta !== 0)) {
      await db
        .update(schema.users)
        .set({ karma: sql`${schema.users.karma} + ${upDelta - downDelta}` })
        .where(eq(schema.users.id, post.authorId));
    }

    return c.json({
      ok: true,
      up: nextUp,
      down: nextDown,
      score: nextUp - nextDown,
      myVote: value,
    });
  }

  // Comment vote
  const [comment] = await db
    .select()
    .from(schema.comments)
    .where(eq(schema.comments.id, targetId))
    .limit(1);
  if (!comment) return c.json({ error: "Comment not found" }, 404);
  if (!assertCampusMember(actor, comment.campusId)) {
    return c.json({ error: "Only verified members of this campus can vote here." }, 403);
  }

  const [prev] = await db
    .select()
    .from(schema.votes)
    .where(
      and(
        eq(schema.votes.userId, actor.userId),
        eq(schema.votes.targetType, "comment"),
        eq(schema.votes.targetId, targetId),
      ),
    )
    .limit(1);

  const prevVal = prev?.value ?? 0;
  const upDelta = (value === 1 ? 1 : 0) - (prevVal === 1 ? 1 : 0);
  const downDelta = (value === -1 ? 1 : 0) - (prevVal === -1 ? 1 : 0);

  if (value === 0) {
    if (prev) {
      await db
        .delete(schema.votes)
        .where(
          and(
            eq(schema.votes.userId, actor.userId),
            eq(schema.votes.targetType, "comment"),
            eq(schema.votes.targetId, targetId),
          ),
        );
    }
  } else if (prev) {
    await db
      .update(schema.votes)
      .set({ value })
      .where(
        and(
          eq(schema.votes.userId, actor.userId),
          eq(schema.votes.targetType, "comment"),
          eq(schema.votes.targetId, targetId),
        ),
      );
  } else {
    await db.insert(schema.votes).values({
      userId: actor.userId,
      targetType: "comment",
      targetId,
      value,
      weight: trustVoteWeight(actor.trustLevel),
    });
  }

  const nextUp = Math.max(0, comment.up + upDelta);
  const nextDown = Math.max(0, comment.down + downDelta);
  await db
    .update(schema.comments)
    .set({ up: nextUp, down: nextDown })
    .where(eq(schema.comments.id, comment.id));

  return c.json({ ok: true, up: nextUp, down: nextDown, score: nextUp - nextDown, myVote: value });
});
