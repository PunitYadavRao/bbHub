import { threadAlias } from "@bbhub/auth";
import { getTrustConfig, RANKING_CONFIG } from "@bbhub/config";
import { createCommentInputSchema } from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { getSecrets } from "../lib/dto.js";
import { type ApiEnv, assertCampusMember, requireVerified } from "../lib/middleware.js";
import { initialModerationState, moderateText, recordModelDecision } from "../lib/moderate.js";
import { getHotStore } from "../lib/store.js";

export const commentsRoute = new Hono<ApiEnv>();

commentsRoute.post(
  "/",
  requireVerified,
  zValidator("json", createCommentInputSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const input = c.req.valid("json");
    const secrets = getSecrets();
    const store = getHotStore();
    const db = getDb();

    const [post] = await db
      .select()
      .from(schema.posts)
      .where(and(eq(schema.posts.id, input.postId), eq(schema.posts.status, "visible")))
      .limit(1);

    if (!post) return c.json({ error: "Post not found" }, 404);
    if (!assertCampusMember(actor, post.campusId)) {
      return c.json({ error: "Verify your membership in this campus to reply." }, 403);
    }

    const trust = getTrustConfig(actor.trustLevel);
    const count = await store.incrWindow(`rl:comments:${actor.userId}`, 3600);
    if (count > trust.commentsPerHour) {
      return c.json({ error: "Hourly comment limit reached." }, 429);
    }

    let depth = 0;
    if (input.parentId) {
      const [parent] = await db
        .select({ depth: schema.comments.depth, postId: schema.comments.postId })
        .from(schema.comments)
        .where(eq(schema.comments.id, input.parentId))
        .limit(1);

      if (!parent || parent.postId !== post.id) {
        return c.json({ error: "Parent comment not found" }, 404);
      }
      depth = Math.min(RANKING_CONFIG.maxCommentDepth, parent.depth + 1);
    }

    const mod = await moderateText(input.body);

    const commentId = uuidv7();
    const createdAt = new Date();
    const initial = initialModerationState(mod, createdAt);
    const status = initial.status;
    const useHandle = input.asHandle && Boolean(actor.handle);

    await db.insert(schema.comments).values({
      id: commentId,
      postId: post.id,
      campusId: post.campusId,
      parentId: input.parentId ?? null,
      authorId: actor.userId,
      asHandle: useHandle,
      body: input.body,
      depth,
      status,
      moderationStatus: initial.moderationStatus,
      hiddenAt: initial.hiddenAt,
      createdAt,
    });
    await recordModelDecision(db, mod, {
      campusId: post.campusId,
      targetType: "comment",
      targetId: commentId,
    });

    // A shadowbanned person's reply is visible only to them, so it must not show in the
    // count everyone else sees.
    if (status === "visible" && actor.status !== "shadowbanned") {
      await db
        .update(schema.posts)
        .set({ commentCount: sql`${schema.posts.commentCount} + 1` })
        .where(eq(schema.posts.id, post.id));
    }

    return c.json(
      {
        ok: true,
        comment: {
          id: commentId,
          postId: post.id,
          parentId: input.parentId ?? null,
          depth,
          asHandle: useHandle,
          authorLabel: useHandle
            ? `@${actor.handle}`
            : threadAlias(actor.userId, post.id, secrets.aliasSecret),
          isOp: post.authorId === actor.userId,
          body: input.body,
          up: 1,
          down: 0,
          status,
          createdAt: createdAt.toISOString(),
        },
      },
      201,
    );
  },
);
