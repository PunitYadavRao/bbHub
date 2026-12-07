import { moderate, type ModerateResult } from "@bbhub/moderation";
import { getSecrets } from "./dto.js";
import { type DbOrTx, recordModerationEvent } from "./moderation-events.js";

/** Runs moderate() with the server's OpenAI key when one is configured. */
export function moderateText(text: string, imageUrls?: string[]): Promise<ModerateResult> {
  return moderate(text, { openAiApiKey: getSecrets().openAiKey || undefined, imageUrls });
}

/** Where new content starts: approve = live, review = live and queued, hide = held. */
export function initialModerationState(result: ModerateResult, now: Date) {
  if (result.decision === "hide") {
    return { status: "held", moderationStatus: "hidden", hiddenAt: now } as const;
  }
  if (result.decision === "review") {
    return { status: "visible", moderationStatus: "reported", hiddenAt: null } as const;
  }
  return { status: "visible", moderationStatus: "approved", hiddenAt: null } as const;
}

/** Stored on the post row for quick debugging; the full record is the model event. */
export function moderationFlags(result: ModerateResult) {
  return result.decision === "approve" && result.reasons.length === 0
    ? null
    : { reasons: result.reasons, decision: result.decision };
}

/** Logs the model's decision on a new post or reply. Never includes the author. */
export function recordModelDecision(
  db: DbOrTx,
  result: ModerateResult,
  target: { campusId: string; targetType: "post" | "comment"; targetId: string },
) {
  return recordModerationEvent(db, {
    ...target,
    source: "model",
    decision: result.decision,
    modelName: result.model_name,
    modelVersion: result.model_version,
    scores: result.scores,
    reason: result.reasons.length > 0 ? result.reasons.join(", ") : null,
  });
}
