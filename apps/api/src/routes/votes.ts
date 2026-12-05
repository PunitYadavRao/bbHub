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

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type TargetType = "post" | "comment";

/** The score people see: never below zero. */
const shownScore = (up: number, down: number) => Math.max(0, up - down);

/**
 * Applies one person's vote and returns the up/down deltas. Runs inside a transaction that
 * already holds a lock on the target row, so two quick clicks can't race each other.
 * Voting the same way twice changes nothing; it never toggles a vote off.
 */
async function applyVote(
  tx: Tx,
  input: {
    userId: string;
    targetType: TargetType;
    targetId: string;
    value: number;
    weight: number;
  },
) {
  const where = and(
    eq(schema.votes.userId, input.userId),
    eq(schema.votes.targetType, input.targetType),
    eq(schema.votes.targetId, input.targetId),
  );
  const [prev] = await tx.select({ value: schema.votes.value }).from(schema.votes).where(where);
  const prevVal = prev?.value ?? 0;
  if (prevVal === input.value) return { upDelta: 0, downDelta: 0 };

  if (input.value === 0) {
    await tx.delete(schema.votes).where(where);
  } else {
    await tx
      .insert(schema.votes)
      .values({
        userId: input.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        value: input.value,
        weight: input.weight,
      })
      .onConflictDoUpdate({
        target: [schema.votes.userId, schema.votes.targetType, schema.votes.targetId],
        set: { value: input.value, weight: input.weight },
      });
  }
  return {
    upDelta: (input.value === 1 ? 1 : 0) - (prevVal === 1 ? 1 : 0),
    downDelta: (input.value === -1 ? 1 : 0) - (prevVal === -1 ? 1 : 0),
  };
}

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
    const [found] = await db
      .select({ campusId: schema.posts.campusId, authorId: schema.posts.authorId })
      .from(schema.posts)
      .where(eq(schema.posts.id, targetId))
      .limit(1);
    if (!found) return c.json({ error: "Post not found" }, 404);
    const membership = assertCampusMember(actor, found.campusId);
    if (!membership) {
      return c.json({ error: "Only verified members of this campus can vote here." }, 403);
    }

    // Votes on your own post carry zero weight
    const isOwn = found.authorId === actor.userId;
    const isVouchRestricted =
      Boolean(membership.vouchRestrictedUntil) && membership.vouchRestrictedUntil! > new Date();
    const weight = isOwn ? 0 : trustVoteWeight(actor.trustLevel, isVouchRestricted);

    const result = await db.transaction(async (tx) => {
      // Lock the post so concurrent votes on it apply one after another.
      const [post] = await tx
        .select()
        .from(schema.posts)
        .where(eq(schema.posts.id, targetId))
        .for("update");
      if (!post) return null;

      const { upDelta, downDelta } = await applyVote(tx, {
        userId: actor.userId,
        targetType: "post",
        targetId,
        value,
        weight,
      });
      const nextUp = Math.max(0, post.up + upDelta);
      const nextDown = Math.max(0, post.down + downDelta);
      if (upDelta === 0 && downDelta === 0) return { post, nextUp, nextDown, changed: false };

      const nextHot = computeHotScore({
        netWeightedVotes: nextUp - nextDown,
        distinctCommenters: post.commentCount,
        createdAtSec: Math.floor(post.createdAt.getTime() / 1000),
      });
      await tx
        .update(schema.posts)
        .set({ up: nextUp, down: nextDown, hot: nextHot })
        .where(eq(schema.posts.id, post.id));
      if (!isOwn) {
        await tx
          .update(schema.users)
          .set({ karma: sql`${schema.users.karma} + ${upDelta - downDelta}` })
          .where(eq(schema.users.id, post.authorId));
      }
      return { post, nextUp, nextDown, nextHot, changed: true };
    });

    if (!result) return c.json({ error: "Post not found" }, 404);
    const { post, nextUp, nextDown } = result;

    // Ranking caches are best effort: a failure here must not fail the vote.
    if (result.changed && result.nextHot !== undefined) {
      try {
        const [campusRow] = await db
          .select({
            memberCount: schema.campuses.memberCount,
            countryCode: schema.campuses.countryCode,
          })
          .from(schema.campuses)
          .where(eq(schema.campuses.id, post.campusId))
          .limit(1);
        const createdAtSec = Math.floor(post.createdAt.getTime() / 1000);
        const countryHot = computeHotScore({
          netWeightedVotes: nextUp - nextDown,
          distinctCommenters: post.commentCount,
          createdAtSec,
          halfLifeSec: RANKING_CONFIG.globalHalfLifeSec,
        });
        const globalHot = computeGlobalHotScore({
          netWeightedVotes: nextUp - nextDown,
          distinctCommenters: post.commentCount,
          createdAtSec,
          activeCampusMembers: campusRow?.memberCount ?? 10,
          firstHourVotes: nextUp,
          isModerationClean: post.status === "visible" && !post.moderationFlags,
        });
        await Promise.all([
          store.zaddHot(`hot:c:${post.campusId}`, result.nextHot, post.id),
          ...(campusRow
            ? [store.zaddHot(`hot:cc:${campusRow.countryCode.toUpperCase()}`, countryHot, post.id)]
            : []),
          ...(globalHot !== null ? [store.zaddHot("hot:global", globalHot, post.id)] : []),
          store.incrWindow(`vote:delta:${post.id}`, 120),
        ]);
      } catch (err) {
        console.error("[votes] ranking cache update failed", err);
      }
    }

    return c.json({
      ok: true,
      up: nextUp,
      down: nextDown,
      score: shownScore(nextUp, nextDown),
      myVote: value,
    });
  }

  // Comment vote
  const [found] = await db
    .select({ campusId: schema.comments.campusId })
    .from(schema.comments)
    .where(eq(schema.comments.id, targetId))
    .limit(1);
  if (!found) return c.json({ error: "Comment not found" }, 404);
  if (!assertCampusMember(actor, found.campusId)) {
    return c.json({ error: "Only verified members of this campus can vote here." }, 403);
  }

  const result = await db.transaction(async (tx) => {
    const [comment] = await tx
      .select({ id: schema.comments.id, up: schema.comments.up, down: schema.comments.down })
      .from(schema.comments)
      .where(eq(schema.comments.id, targetId))
      .for("update");
    if (!comment) return null;
    const { upDelta, downDelta } = await applyVote(tx, {
      userId: actor.userId,
      targetType: "comment",
      targetId,
      value,
      weight: trustVoteWeight(actor.trustLevel),
    });
    const nextUp = Math.max(0, comment.up + upDelta);
    const nextDown = Math.max(0, comment.down + downDelta);
    if (upDelta !== 0 || downDelta !== 0) {
      await tx
        .update(schema.comments)
        .set({ up: nextUp, down: nextDown })
        .where(eq(schema.comments.id, comment.id));
    }
    return { nextUp, nextDown };
  });

  if (!result) return c.json({ error: "Comment not found" }, 404);
  return c.json({
    ok: true,
    up: result.nextUp,
    down: result.nextDown,
    score: shownScore(result.nextUp, result.nextDown),
    myVote: value,
  });
});
