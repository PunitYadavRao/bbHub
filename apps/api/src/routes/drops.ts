import { CACHE_HEADERS } from "@bbhub/config";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { computeHotScore } from "@bbhub/ranking";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { toPostCardDto } from "../lib/dto.js";
import { type ApiEnv, assertCampusMember, requireVerified } from "../lib/middleware.js";
import {
  initialModerationState,
  moderateText,
  moderationFlags,
  recordModelDecision,
} from "../lib/moderate.js";
import { visibleToViewer } from "../lib/visibility.js";

export const dropsRoute = new Hono<ApiEnv>();

dropsRoute.get("/active", async (c) => {
  const campusSlug = c.req.query("campusSlug");
  const db = getDb();

  let campus = null;
  if (campusSlug) {
    const [row] = await db
      .select()
      .from(schema.campuses)
      .where(eq(schema.campuses.slug, campusSlug))
      .limit(1);
    campus = row ?? null;
  }

  const [campusDrop] = campus
    ? await db
        .select()
        .from(schema.drops)
        .where(eq(schema.drops.campusId, campus.id))
        .orderBy(desc(schema.drops.opensAt))
        .limit(1)
    : [];

  const [globalDrop] = await db
    .select()
    .from(schema.drops)
    .where(isNull(schema.drops.campusId))
    .orderBy(desc(schema.drops.opensAt))
    .limit(1);

  const activeDrop = campusDrop ?? globalDrop ?? null;
  const answers = activeDrop
    ? await db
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
            eq(schema.posts.kind, "drop_answer"),
            eq(schema.posts.status, "visible"),
            visibleToViewer(schema.posts.authorId, c.get("actor")?.userId),
            campus ? eq(schema.posts.campusId, campus.id) : undefined,
          ),
        )
        .orderBy(desc(schema.posts.up), desc(schema.posts.createdAt))
        .limit(30)
    : [];

  c.header("Cache-Control", CACHE_HEADERS.feed);
  return c.json({
    campusDrop: campusDrop ?? null,
    globalDrop: globalDrop ?? null,
    answers: answers.map((a) => toPostCardDto(a)),
  });
});

dropsRoute.post(
  "/:id/answer",
  requireVerified,
  zValidator(
    "json",
    z.object({
      campusId: z.string().uuid(),
      body: z.string().trim().min(2).max(1000),
      asHandle: z.boolean().default(false),
    }),
  ),
  async (c) => {
    const dropId = c.req.param("id");
    const { campusId, body, asHandle } = c.req.valid("json");
    const actor = c.get("actor")!;
    const db = getDb();

    if (!assertCampusMember(actor, campusId)) {
      return c.json({ error: "Verify membership in this campus first." }, 403);
    }

    const [drop] = await db.select().from(schema.drops).where(eq(schema.drops.id, dropId)).limit(1);
    if (!drop) return c.json({ error: "Drop not found" }, 404);

    const mod = await moderateText(body);

    const postId = uuidv7();
    const now = new Date();
    const hot = computeHotScore({
      netWeightedVotes: 1,
      createdAtSec: Math.floor(now.getTime() / 1000),
    });

    await db.insert(schema.posts).values({
      id: postId,
      campusId,
      authorId: actor.userId,
      asHandle: asHandle && Boolean(actor.handle),
      kind: "drop_answer",
      moduleKey: "drop",
      title: drop.question,
      body,
      hot,
      ...initialModerationState(mod, now),
      moderationFlags: moderationFlags(mod),
      createdAt: now,
    });
    await recordModelDecision(db, mod, { campusId, targetType: "post", targetId: postId });

    return c.json({ ok: true, postId }, 201);
  },
);
