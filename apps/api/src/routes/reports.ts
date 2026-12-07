import { getTrustConfig, MODERATION_CONFIG } from "@bbhub/config";
import { reportInputSchema } from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { type ApiEnv, requireVerified } from "../lib/middleware.js";
import { type DbOrTx, recordModerationEvent } from "../lib/moderation-events.js";
import { getHotStore } from "../lib/store.js";

export const reportsRoute = new Hono<ApiEnv>();

type TargetType = "post" | "comment";

type TargetState = {
  campusId: string;
  status: string;
  moderationStatus: string;
  reportCount: number;
};

async function findTarget(db: DbOrTx, type: TargetType, id: string) {
  const table = type === "post" ? schema.posts : schema.comments;
  const [row] = await db
    .select({ campusId: table.campusId })
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  return row ?? null;
}

/** Adds one open report to the item's count and returns its state after the increment. */
async function bumpReportCount(db: DbOrTx, type: TargetType, id: string) {
  if (type === "post") {
    const [row] = await db
      .update(schema.posts)
      .set({ reportCount: sql`${schema.posts.reportCount} + 1` })
      .where(eq(schema.posts.id, id))
      .returning({
        campusId: schema.posts.campusId,
        status: schema.posts.status,
        moderationStatus: schema.posts.moderationStatus,
        reportCount: schema.posts.reportCount,
      });
    return row satisfies TargetState | undefined;
  }
  const [row] = await db
    .update(schema.comments)
    .set({ reportCount: sql`${schema.comments.reportCount} + 1` })
    .where(eq(schema.comments.id, id))
    .returning({
      campusId: schema.comments.campusId,
      status: schema.comments.status,
      moderationStatus: schema.comments.moderationStatus,
      reportCount: schema.comments.reportCount,
    });
  return row satisfies TargetState | undefined;
}

async function setQueueState(
  db: DbOrTx,
  type: TargetType,
  id: string,
  next: { moderationStatus: "reported" } | { moderationStatus: "hidden"; status: "held" },
) {
  const values =
    next.moderationStatus === "hidden"
      ? { moderationStatus: "hidden", status: "held", hiddenAt: new Date() }
      : { moderationStatus: "reported" };
  if (type === "post") {
    await db.update(schema.posts).set(values).where(eq(schema.posts.id, id));
  } else {
    await db.update(schema.comments).set(values).where(eq(schema.comments.id, id));
  }
}

/**
 * Report a post or comment. The response never says anything about other reports or reporters.
 *   - one report per person per item (unique index; a repeat is answered "already reported")
 *   - MODERATION_CONFIG.reportQueueThreshold reports, or one priority (doxxing) report, put the
 *     item in the review queue while it stays visible
 *   - open reports weighing MODERATION_CONFIG.autoHideWeightedReports hide it until reviewed
 */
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

  const target = await findTarget(db, input.targetType, input.targetId);
  if (!target) {
    return c.json({ error: "Target not found" }, 404);
  }

  const weight = Math.max(0.5, trust.voteWeight * 2);
  const isPriority = MODERATION_CONFIG.priorityReasons.includes(input.reason);

  const outcome = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(schema.reports)
      .values({
        id: uuidv7(),
        campusId: target.campusId,
        targetType: input.targetType,
        targetId: input.targetId,
        reporterId: actor.userId,
        reason: input.reason,
        detail: input.note ?? null,
        weight,
        status: "open",
      })
      .onConflictDoNothing({
        target: [schema.reports.reporterId, schema.reports.targetType, schema.reports.targetId],
      })
      .returning({ id: schema.reports.id });
    // A double-click raced past the check above; the unique index kept one report.
    if (!inserted) return "duplicate" as const;

    const state = await bumpReportCount(tx, input.targetType, input.targetId);
    if (!state) return "missing" as const;

    const [sumRow] = await tx
      .select({ totalWeight: sql<number>`coalesce(sum(${schema.reports.weight}), 0)::real` })
      .from(schema.reports)
      .where(
        and(
          eq(schema.reports.targetType, input.targetType),
          eq(schema.reports.targetId, input.targetId),
          eq(schema.reports.status, "open"),
        ),
      );
    const weightedReports = Number(sumRow?.totalWeight ?? 0);

    if (
      state.status === "visible" &&
      weightedReports >= MODERATION_CONFIG.autoHideWeightedReports
    ) {
      await setQueueState(tx, input.targetType, input.targetId, {
        moderationStatus: "hidden",
        status: "held",
      });
      await recordModerationEvent(tx, {
        campusId: state.campusId,
        targetType: input.targetType,
        targetId: input.targetId,
        source: "system",
        decision: "auto_hidden",
        reason: `Open reports reached weight ${weightedReports.toFixed(1)}`,
        details: { reportCount: state.reportCount, weightedReports },
      });
    } else if (
      state.moderationStatus === "approved" &&
      (state.reportCount >= MODERATION_CONFIG.reportQueueThreshold || isPriority)
    ) {
      await setQueueState(tx, input.targetType, input.targetId, {
        moderationStatus: "reported",
      });
      await recordModerationEvent(tx, {
        campusId: state.campusId,
        targetType: input.targetType,
        targetId: input.targetId,
        source: "system",
        decision: "queued",
        reason: isPriority
          ? `Priority report: ${input.reason}`
          : `${state.reportCount} reports from different people`,
        details: { reportCount: state.reportCount, priority: isPriority },
      });
    }
    return "ok" as const;
  });

  if (outcome === "duplicate") return c.json({ ok: true, alreadyReported: true });
  if (outcome === "missing") return c.json({ error: "Target not found" }, 404);
  return c.json({ ok: true }, 201);
});
