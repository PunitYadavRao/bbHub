import {
  CAMPUS_STATUSES,
  CAMPUS_TYPES,
  DOMAIN_KINDS,
  DOMAIN_STATUSES,
  FEED_SORTS,
  MODERATION_ACTIONS,
  MODULE_KEYS,
  POST_KINDS,
  POST_STATUSES,
  REPORT_REASONS,
  USER_ROLES,
  USER_STATUSES,
  VERIFICATION_METHODS,
} from "@bbhub/config";
import { z } from "zod";

export const uuidSchema = z.string().uuid();

// ---------------------------------------------------------------------------
// Campuses & Search
// ---------------------------------------------------------------------------

export const campusSummarySchema = z.object({
  id: uuidSchema,
  slug: z.string(),
  name: z.string(),
  shortName: z.string().nullable(),
  aliases: z.array(z.string()),
  type: z.enum(CAMPUS_TYPES),
  countryCode: z.string().length(2),
  region: z.string().nullable(),
  city: z.string().nullable(),
  tz: z.string(),
  logoUrl: z.string(),
  website: z.string().nullable(),
  status: z.enum(CAMPUS_STATUSES),
  memberCount: z.number().int().nonnegative(),
  unlockThreshold: z.number().int().positive(),
});
export type CampusSummary = z.infer<typeof campusSummarySchema>;

export const campusModuleStateSchema = z.object({
  key: z.enum(MODULE_KEYS),
  enabled: z.boolean(),
  config: z.record(z.string(), z.unknown()),
});
export type CampusModuleState = z.infer<typeof campusModuleStateSchema>;

export const campusDetailSchema = campusSummarySchema.extend({
  domains: z.array(
    z.object({
      domain: z.string(),
      kind: z.enum(DOMAIN_KINDS),
      status: z.enum(DOMAIN_STATUSES),
    }),
  ),
  modules: z.array(campusModuleStateSchema),
});
export type CampusDetail = z.infer<typeof campusDetailSchema>;

export const campusSearchQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  country: z.string().trim().length(2).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const suggestCampusInputSchema = z.object({
  name: z.string().trim().min(3).max(160),
  city: z.string().trim().min(2).max(100),
  countryCode: z.string().trim().length(2).toUpperCase().default("IN"),
  website: z.string().trim().url().max(255),
  emailDomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, "Enter a valid domain like college.edu.in"),
});
export type SuggestCampusInput = z.infer<typeof suggestCampusInputSchema>;

// ---------------------------------------------------------------------------
// Auth & Verification
// ---------------------------------------------------------------------------

export const sendOtpInputSchema = z.object({
  email: z.string().trim().email().max(254),
  campusId: uuidSchema.optional(),
  turnstileToken: z.string().optional(),
});
export type SendOtpInput = z.infer<typeof sendOtpInputSchema>;

export const verifyOtpInputSchema = z.object({
  email: z.string().trim().email().max(254),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
  campusId: uuidSchema.optional(),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpInputSchema>;

export const pickHandleInputSchema = z.object({
  handle: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[a-zA-Z0-9_]+$/, "Only letters, numbers, and _ allowed")
    .nullable(),
  avatarId: z.string().trim().max(64).nullable().optional(),
});
export type PickHandleInput = z.infer<typeof pickHandleInputSchema>;

export const proposeDomainInputSchema = z.object({
  campusId: uuidSchema,
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/),
  kind: z.enum(DOMAIN_KINDS).default("student"),
});

export const idCardVerificationInputSchema = z.object({
  campusId: uuidSchema,
  evidenceKey: z.string().trim().min(5).max(255),
  note: z.string().trim().max(300).optional(),
});

export const vouchRequestInputSchema = z.object({
  campusId: uuidSchema,
  note: z.string().trim().max(300).optional(),
});

export const vouchApproveInputSchema = z.object({
  requestId: uuidSchema,
});

export const meStateQuerySchema = z.object({
  ids: z.string().trim().max(2000).optional(),
});

export const meProfileSchema = z.object({
  authenticated: z.boolean(),
  user: z
    .object({
      id: uuidSchema,
      handle: z.string().nullable(),
      role: z.enum(USER_ROLES),
      status: z.enum(USER_STATUSES),
      trustLevel: z.number().int().min(0).max(3),
      karma: z.number().int(),
      badges: z.array(z.string()),
      memberships: z.array(
        z.object({
          campusId: uuidSchema,
          campusSlug: z.string(),
          campusName: z.string(),
          method: z.enum(VERIFICATION_METHODS),
          kind: z.enum(DOMAIN_KINDS),
          isPrimary: z.boolean(),
        }),
      ),
    })
    .nullable(),
  votes: z.record(z.string(), z.number().int()),
  /** Poll posts this person answered: post id -> chosen option id. */
  polls: z.record(z.string(), z.string()).optional(),
  /** Posts this person already reported. */
  reported: z.array(z.string()).optional(),
});
export type MeProfile = z.infer<typeof meProfileSchema>;

// ---------------------------------------------------------------------------
// Feed, Posts, Comments, Votes, Reports
// ---------------------------------------------------------------------------

export const feedQuerySchema = z.object({
  scope: z.enum(["global", "country", "city", "campus"]).default("global"),
  campusSlug: z.string().trim().optional(),
  country: z.string().trim().length(2).optional(),
  city: z.string().trim().max(100).optional(),
  sort: z.enum(FEED_SORTS).default("hot"),
  moduleKey: z.enum(MODULE_KEYS).optional(),
  q: z.string().trim().max(80).optional(),
  cursor: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const postMediaDtoSchema = z.object({
  id: uuidSchema,
  url480: z.string(),
  url1080: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thumbhash: z.string().nullable(),
});
export type PostMediaDto = z.infer<typeof postMediaDtoSchema>;

export const pollOptionDtoSchema = z.object({
  id: z.string(),
  label: z.string(),
  votes: z.number().int().nonnegative(),
});

// Public DTO: NEVER includes authorId or emailHmac!
export const postCardDtoSchema = z.object({
  id: uuidSchema,
  campusId: uuidSchema,
  campusSlug: z.string(),
  campusName: z.string(),
  kind: z.enum(POST_KINDS),
  moduleKey: z.string().nullable(),
  title: z.string().nullable(),
  body: z.string(),
  asHandle: z.boolean(),
  authorLabel: z.string(),
  authorBadges: z.array(z.string()),
  media: z.array(postMediaDtoSchema),
  pollOptions: z.array(pollOptionDtoSchema).nullable(),
  up: z.number().int().nonnegative(),
  down: z.number().int().nonnegative(),
  score: z.number().int(),
  hot: z.number(),
  commentCount: z.number().int().nonnegative(),
  status: z.enum(POST_STATUSES),
  createdAt: z.string(),
});
export type PostCardDto = z.infer<typeof postCardDtoSchema>;

/** Real headline numbers for one campus (GET /campuses/:slug/stats). */
export const campusStatsSchema = z.object({
  /** Verified, unexpired student memberships. */
  studentsCount: z.number().int().nonnegative(),
  /** Visible posts since local midnight in the campus time zone. */
  postsTodayCount: z.number().int().nonnegative(),
});
export type CampusStats = z.infer<typeof campusStatsSchema>;

export const createPostInputSchema = z.object({
  campusId: uuidSchema,
  kind: z.enum(POST_KINDS).default("text"),
  moduleKey: z.enum(MODULE_KEYS).nullable().optional(),
  asHandle: z.boolean().default(false),
  title: z.string().trim().max(180).nullable().optional(),
  body: z.string().trim().min(1).max(4000),
  mediaIds: z.array(uuidSchema).max(4).default([]),
  pollOptions: z.array(z.string().trim().min(1).max(80)).min(2).max(6).optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
  turnstileToken: z.string().optional(),
});
export type CreatePostInput = z.infer<typeof createPostInputSchema>;

export const commentDtoSchema = z.object({
  id: uuidSchema,
  postId: uuidSchema,
  parentId: uuidSchema.nullable(),
  depth: z.number().int().min(0).max(2),
  asHandle: z.boolean(),
  authorLabel: z.string(),
  isOp: z.boolean(),
  body: z.string(),
  up: z.number().int().nonnegative(),
  down: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type CommentDto = z.infer<typeof commentDtoSchema>;

export const createCommentInputSchema = z.object({
  postId: uuidSchema,
  parentId: uuidSchema.nullable().optional(),
  asHandle: z.boolean().default(false),
  body: z.string().trim().min(1).max(2000),
});
export type CreateCommentInput = z.infer<typeof createCommentInputSchema>;

export const voteInputSchema = z.object({
  targetType: z.enum(["post", "comment"]),
  targetId: uuidSchema,
  value: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
});
export type VoteInput = z.infer<typeof voteInputSchema>;

export const reportInputSchema = z.object({
  targetType: z.enum(["post", "comment"]),
  targetId: uuidSchema,
  reason: z.enum(REPORT_REASONS),
  /** Optional note from the reporter (stored in reports.detail). */
  note: z.string().trim().max(500).optional(),
});
export type ReportInput = z.infer<typeof reportInputSchema>;

// ---------------------------------------------------------------------------
// Media upload slots
// ---------------------------------------------------------------------------

export const requestUploadSlotsInputSchema = z.object({
  files: z
    .array(
      z.object({
        contentType: z.enum(["image/webp", "image/jpeg", "image/png"]),
        bytes: z
          .number()
          .int()
          .positive()
          .max(5 * 1024 * 1024),
      }),
    )
    .min(1)
    .max(4),
});
export type RequestUploadSlotsInput = z.infer<typeof requestUploadSlotsInputSchema>;

export const uploadSlotSchema = z.object({
  uploadId: uuidSchema,
  key: z.string(),
  putUrl: z.string(),
  expiresAt: z.string(),
});

// ---------------------------------------------------------------------------
// Modules
// ---------------------------------------------------------------------------

export const messRateInputSchema = z.object({
  campusId: uuidSchema,
  itemId: uuidSchema,
  rating: z.number().int().min(1).max(5),
  note: z.string().trim().max(200).optional(),
});

export const wordleGuessInputSchema = z.object({
  campusId: uuidSchema,
  guess: z
    .string()
    .trim()
    .length(5)
    .regex(/^[a-zA-Z]{5}$/),
});

export const qnaAskInputSchema = z.object({
  campusId: uuidSchema,
  question: z.string().trim().min(8).max(500),
  applicantLabel: z.string().trim().max(40).default("Prospective student"),
  turnstileToken: z.string().optional(),
});

export const qnaAnswerInputSchema = z.object({
  questionId: uuidSchema,
  body: z.string().trim().min(3).max(3000),
  asHandle: z.boolean().default(false),
});

export const issueStatusUpdateInputSchema = z.object({
  postId: uuidSchema,
  status: z.enum(["open", "acknowledged", "in_progress", "resolved"]),
  note: z.string().trim().min(2).max(500),
});

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

export const adminCampusPatchSchema = z.object({
  name: z.string().trim().min(2).max(200).optional(),
  shortName: z.string().trim().max(40).nullable().optional(),
  status: z.enum(CAMPUS_STATUSES).optional(),
  tz: z.string().trim().max(64).optional(),
  unlockThreshold: z.number().int().min(1).max(1000).optional(),
  reason: z.string().trim().min(3).max(300),
});

export const adminCampusModuleToggleSchema = z.object({
  moduleKey: z.enum(MODULE_KEYS),
  enabled: z.boolean(),
  config: z.record(z.string(), z.unknown()).default({}),
  reason: z.string().trim().min(3).max(300),
});

export const adminDomainDecisionSchema = z.object({
  status: z.enum(DOMAIN_STATUSES),
  kind: z.enum(DOMAIN_KINDS).optional(),
  reason: z.string().trim().min(3).max(300),
});

export const adminVerificationDecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(3).max(300),
});

export const adminQueueQuerySchema = z.object({
  tab: z.enum(["reported", "hidden", "actioned"]).default("reported"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  q: z.string().trim().max(80).optional(),
});
export type AdminQueueQuery = z.infer<typeof adminQueueQuerySchema>;

export const moderationTargetSchema = z.object({
  targetType: z.enum(["post", "comment"]),
  targetId: uuidSchema,
});
export type ModerationTarget = z.infer<typeof moderationTargetSchema>;

/** One action on one or many items (bulk). Shadowban and ban act on each item's author. */
export const adminModerationActionSchema = z
  .object({
    items: z.array(moderationTargetSchema).min(1).max(50),
    action: z.enum(MODERATION_ACTIONS),
    reason: z.string().trim().min(3).max(300),
    /** Ban length in days; null = permanent. Required when action is "ban". */
    banDays: z.number().int().min(1).max(3650).nullable().optional(),
  })
  .refine((v) => v.action !== "ban" || v.banDays !== undefined, {
    message: "Pick a ban length.",
    path: ["banDays"],
  });
export type AdminModerationActionInput = z.infer<typeof adminModerationActionSchema>;

export const adminUserUpdateSchema = z
  .object({
    role: z.enum(USER_ROLES).optional(),
    status: z.enum(USER_STATUSES).optional(),
    trustLevel: z.number().int().min(0).max(3).optional(),
    /** Ban length in days when status becomes "banned"; null = permanent. */
    banDays: z.number().int().min(1).max(3650).nullable().optional(),
    reason: z.string().trim().min(3).max(300),
  })
  .refine((v) => v.banDays === undefined || v.status === "banned", {
    message: "A ban length only applies when banning.",
    path: ["banDays"],
  });
export type AdminUserUpdateInput = z.infer<typeof adminUserUpdateSchema>;

export const adminModerationEventsQuerySchema = z.object({
  source: z.enum(["model", "system", "human"]).optional(),
  decision: z
    .string()
    .trim()
    .regex(/^[a-z_]{2,40}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const adminUsersListQuerySchema = z.object({
  view: z.enum(["sanctioned", "team"]).default("sanctioned"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const adminDropCreateSchema = z.object({
  campusId: uuidSchema.nullable().default(null),
  question: z.string().trim().min(5).max(280),
  opensAt: z.string().datetime(),
  closesAt: z.string().datetime(),
  reason: z.string().trim().min(3).max(300),
});

export const adminCampusMergeSchema = z.object({
  targetCampusId: uuidSchema,
  reason: z.string().trim().min(3).max(300),
});

export const adminLegalRevealRequestSchema = z.object({
  targetType: z.enum(["post", "comment"]),
  targetId: uuidSchema,
  legalReference: z.string().trim().min(4).max(200),
  reason: z.string().trim().min(5).max(300),
});

export const adminLegalRevealApproveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().min(3).max(300),
});

export const adminImportRunSchema = z.object({
  source: z.enum(["openalex", "ror", "hipo", "aishe", "all"]).default("openalex"),
  limit: z.number().int().min(1).max(500).default(100),
  reason: z.string().trim().min(3).max(300),
});
