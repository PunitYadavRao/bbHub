import { type BbhubDb, schema, uuidv7 } from "@bbhub/db";

/** The database handle or an open transaction on it. */
export type DbOrTx = BbhubDb | Parameters<Parameters<BbhubDb["transaction"]>[0]>[0];

export type ModerationEventInput = {
  campusId?: string | null;
  targetType: "post" | "comment" | "user";
  targetId: string;
  /** model = automatic check of new content, system = thresholds/expiry, human = an admin. */
  source: "model" | "system" | "human";
  decision: string;
  modelName?: string | null;
  modelVersion?: string | null;
  scores?: Record<string, number> | null;
  actorId?: string | null;
  reason?: string | null;
  details?: Record<string, unknown> | null;
};

/**
 * Appends one row to moderation_events. Item events (post/comment) never carry the author's
 * id, so the log cannot be used to link anonymous content to an account.
 */
export async function recordModerationEvent(db: DbOrTx, input: ModerationEventInput) {
  await db.insert(schema.moderationEvents).values({
    id: uuidv7(),
    campusId: input.campusId ?? null,
    targetType: input.targetType,
    targetId: input.targetId,
    source: input.source,
    decision: input.decision,
    modelName: input.modelName ?? null,
    modelVersion: input.modelVersion ?? null,
    scores: input.scores ?? null,
    actorId: input.actorId ?? null,
    reason: input.reason ?? null,
    details: input.details ?? null,
  });
}
