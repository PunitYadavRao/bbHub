/**
 * Every moderation threshold in one place. Change a number here; nothing else needs editing.
 */

export const REPORT_REASONS = [
  "harassment",
  "hate",
  "self_harm",
  "doxxing",
  "spam",
  "personal_info",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const MODERATION_STATUSES = ["approved", "reported", "hidden", "removed"] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export const MODERATION_ACTIONS = ["approve", "hide", "remove", "shadowban", "ban"] as const;
export type ModerationAction = (typeof MODERATION_ACTIONS)[number];

export const MODERATION_CONFIG = {
  /** Open reports from different people that move an item into the review queue. */
  reportQueueThreshold: 3,
  /**
   * A single report with one of these reasons queues the item at once and puts it above
   * everything else (the /grievance page promises doxxing takedowns within 72 hours).
   */
  priorityReasons: ["doxxing"] as readonly ReportReason[],
  /**
   * Safety net: once open reports reach this weight the item is hidden until a moderator looks
   * at it. Each report weighs max(0.5, 2 x the reporter's trust vote weight).
   */
  autoHideWeightedReports: 5,
  /** moderate(): category scores (0..1) at or above these hide or queue new content. */
  model: {
    /** A score at or above this hides the item until a moderator approves it. */
    hideAt: 0.85,
    /** At or above this (below hideAt) the item stays up and joins the review queue. */
    reviewAt: 0.5,
    /** Give up on the external model after this long and use the local rules alone. */
    timeoutMs: 4000,
  },
  /** Ban lengths offered in the dashboard, in days; null = permanent. */
  banDurationsDays: [1, 7, 30, null] as readonly (number | null)[],
  /** How far back the "Recently actioned" queue tab looks. */
  recentlyActionedDays: 7,
  /** Items per page in the review queue. */
  queuePageSize: 25,
} as const;
