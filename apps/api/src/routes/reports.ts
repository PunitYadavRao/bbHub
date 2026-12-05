import { getTrustConfig } from "@bbhub/config";
import { reportInputSchema } from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { shouldAutoHideByReports } from "@bbhub/moderation";
import { zValidator } from "@hono/zod-validator";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { type ApiEnv, requireVerified } from "../lib/middleware.js";
import { getHotStore } from "../lib/store.js";

export const reportsRoute = new Hono<ApiEnv>();

reportsRoute.post("/", requireVerified, zValidator("json", reportInputSchema), async (c) => {
  const actor = c.get("actor")!;
  const input = c.req.valid("json");
  const trust = getTrustConfig(actor.trustLevel);
  const store = getHotStore();
  const db = getDb();

  // Reporting the same thing twice does nothing more: it stays reported.
  const [already] = await db
    .select({ id: schema.reports.id })
    .from(schema.reports)
    .where(
      and(
        eq(schema.reports.reporterId, actor.userId),
        eq(schema.reports.targetType, input.targetType),
        eq(schema.reports.targetId, input.targetId),
      ),
    )
    .limit(1);
  if (already) return c.json({ ok: true, alreadyReported: true });

  const count = await store.incrWindow(`rl:reports:${actor.userId}`, 86400);
  if (count > trust.reportsPerDay) {
    return c.json({ error: "Daily report limit reached." }, 429);
  }

  let campusId: string | null = null;

  if (input.targetType === "post") {
    const [post] = await db
      .select({ campusId: schema.posts.campusId })
      .from(schema.posts)
      .where(eq(schema.posts.id, input.targetId))
      .limit(1);
    campusId = post?.campusId ?? null;
  } else {
    const [comment] = await db
      .select({ campusId: schema.comments.campusId })
      .from(schema.comments)
      .where(eq(schema.comments.id, input.targetId))
      .limit(1);
    campusId = comment?.campusId ?? null;
  }

  if (!campusId) {
    return c.json({ error: "Target not found" }, 404);
  }

  const weight = Math.max(0.5, trust.voteWeight * 2);
  await db.insert(schema.reports).values({
    id: uuidv7(),
    campusId,
    targetType: input.targetType,
    targetId: input.targetId,
    reporterId: actor.userId,
    reason: input.reason,
    detail: input.detail ?? null,
    weight,
    status: "open",
  });

  const [sumRow] = await db
    .select({ totalWeight: sql<number>`coalesce(sum(${schema.reports.weight}), 0)::real` })
    .from(schema.reports)
    .where(
      and(
        eq(schema.reports.targetType, input.targetType),
        eq(schema.reports.targetId, input.targetId),
        eq(schema.reports.status, "open"),
      ),
    );

  const autoHeld = shouldAutoHideByReports(sumRow?.totalWeight ?? 0);
  if (autoHeld) {
    if (input.targetType === "post") {
      await db
        .update(schema.posts)
        .set({ status: "held" })
        .where(eq(schema.posts.id, input.targetId));
    } else {
      await db
        .update(schema.comments)
        .set({ status: "held" })
        .where(eq(schema.comments.id, input.targetId));
    }
  }

  return c.json({ ok: true, autoHeld }, 201);
});
