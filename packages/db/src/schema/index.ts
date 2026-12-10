import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const citext = customType<{ data: string }>({
  dataType() {
    return "citext";
  },
});

// ---------------------------------------------------------------------------
// Campuses, Domains, Overrides, Modules
// ---------------------------------------------------------------------------

export const campuses = pgTable(
  "campuses",
  {
    id: uuid("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    shortName: text("short_name"),
    aliases: text("aliases")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    type: text("type").notNull().default("university"), // university | college | standalone
    parentId: uuid("parent_id"),
    countryCode: text("country_code").notNull().default("IN"),
    region: text("region"),
    city: text("city"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    tz: text("tz").notNull().default("Asia/Kolkata"),
    logoKey: text("logo_key"),
    website: text("website"),
    rorId: text("ror_id"),
    openalexId: text("openalex_id"),
    wikidataId: text("wikidata_id"),
    aisheCode: text("aishe_code"),
    status: text("status").notNull().default("seeded"), // seeded | live | paused | hidden
    memberCount: integer("member_count").notNull().default(0),
    unlockThreshold: integer("unlock_threshold").notNull().default(10),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("campuses_country_city_idx").on(table.countryCode, table.city),
    index("campuses_status_members_idx").on(table.status, table.memberCount),
    uniqueIndex("campuses_ror_id_uidx")
      .on(table.rorId)
      .where(sql`${table.rorId} IS NOT NULL`),
    uniqueIndex("campuses_openalex_id_uidx")
      .on(table.openalexId)
      .where(sql`${table.openalexId} IS NOT NULL`),
    uniqueIndex("campuses_aishe_code_uidx")
      .on(table.aisheCode)
      .where(sql`${table.aisheCode} IS NOT NULL`),
  ],
);

export const campusDomains = pgTable(
  "campus_domains",
  {
    domain: text("domain").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("student"), // student | staff | alumni
    status: text("status").notNull().default("active"), // active | pending | blocked
    source: text("source").notNull().default("hipo"), // hipo | ror | openalex | admin | user_proposed
    otpVerifiedCount: integer("otp_verified_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("campus_domains_campus_idx").on(table.campusId, table.status)],
);

export const campusOverrides = pgTable(
  "campus_overrides",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    field: text("field").notNull(),
    value: jsonb("value").notNull(),
    editorId: uuid("editor_id").notNull(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("campus_overrides_campus_field_uidx").on(table.campusId, table.field)],
);

export const campusModules = pgTable(
  "campus_modules",
  {
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    moduleKey: text("module_key").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.campusId, table.moduleKey] })],
);

// ---------------------------------------------------------------------------
// Identity Vault: NEVER store plain-text emails (the encrypted copy lives in user_emails)!
// ---------------------------------------------------------------------------

export const presetAvatars = pgTable("preset_avatars", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  imageUrl: text("image_url").notNull(),
  category: text("category").notNull().default("campus"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    emailHmac: text("email_hmac").notNull().unique(),
    handle: citext("handle").unique(),
    avatarId: text("avatar_id").references(() => presetAvatars.id),
    role: text("role").notNull().default("user"), // super_admin | staff | data_editor | campus_mod | user
    status: text("status").notNull().default("active"), // active | limited | shadowbanned | banned
    trustLevel: integer("trust_level").notNull().default(0),
    karma: integer("karma").notNull().default(0),
    isOfficial: boolean("is_official").notNull().default(false),
    bannedUntil: timestamp("banned_until", { withTimezone: true }), // null with status "banned" = permanent
    banReason: text("ban_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("users_sanctioned_idx")
      .on(table.status)
      .where(sql`${table.status} <> 'active'`),
  ],
);

/**
 * The email each account signed in with, AES-256-GCM encrypted (see encryptEmail in @bbhub/auth).
 * Readable only by super admins through the admin API; every read is written to audit_log.
 * Filled at sign-in, so accounts created before 0003 appear after their next sign-in.
 */
export const userEmails = pgTable("user_emails", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  emailCiphertext: text("email_ciphertext").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("sessions_user_idx").on(table.userId)],
);

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").primaryKey(),
    emailHmac: text("email_hmac").notNull(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("otp_challenges_hmac_idx").on(table.emailHmac, table.createdAt)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    method: text("method").notNull().default("email"), // email | google | id_card | vouch
    kind: text("kind").notNull().default("student"), // student | staff | alumni
    verifiedAt: timestamp("verified_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    vouchRestrictedUntil: timestamp("vouch_restricted_until", { withTimezone: true }),
    isPrimary: boolean("is_primary").notNull().default(true),
  },
  (table) => [
    uniqueIndex("memberships_user_campus_uidx").on(table.userId, table.campusId),
    index("memberships_campus_idx").on(table.campusId),
  ],
);

export const verificationRequests = pgTable(
  "verification_requests",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    method: text("method").notNull(), // id_card | vouch | domain_proposal
    evidenceKey: text("evidence_key"),
    proposedDomain: text("proposed_domain"),
    vouchApprovals: uuid("vouch_approvals")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    note: text("note"),
    status: text("status").notNull().default("pending"), // pending | approved | rejected
    reviewerId: uuid("reviewer_id"),
    reviewReason: text("review_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (table) => [index("verification_requests_status_idx").on(table.status, table.campusId)],
);

// ---------------------------------------------------------------------------
// Content: Posts, Media, Comments, Votes, Reports, Drops, Top 10
// ---------------------------------------------------------------------------

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey(), // UUIDv7
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    asHandle: boolean("as_handle").notNull().default(false),
    kind: text("kind").notNull().default("text"), // text | image | poll | drop_answer | issue | question
    moduleKey: text("module_key"),
    title: text("title"),
    body: text("body").notNull(),
    pollOptions: jsonb("poll_options").$type<{ id: string; label: string; votes: number }[]>(),
    mediaCount: integer("media_count").notNull().default(0),
    up: integer("up").notNull().default(1),
    down: integer("down").notNull().default(0),
    hot: doublePrecision("hot").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    status: text("status").notNull().default("visible"), // visible | processing | held | removed
    moderationStatus: text("moderation_status").notNull().default("approved"), // approved | reported | hidden | removed
    reportCount: integer("report_count").notNull().default(0), // open reports awaiting review
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    moderationFlags: jsonb("moderation_flags").$type<Record<string, unknown>>(),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("posts_campus_id_visible_idx")
      .on(table.campusId, table.id.desc())
      .where(sql`${table.status} = 'visible'`),
    index("posts_campus_hot_visible_idx")
      .on(table.campusId, table.hot.desc())
      .where(sql`${table.status} = 'visible'`),
    index("posts_author_idx").on(table.authorId),
    uniqueIndex("posts_author_idempotency_uidx")
      .on(table.authorId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index("posts_moderation_queue_idx")
      .on(table.moderationStatus, table.reportCount.desc())
      .where(sql`${table.moderationStatus} IN ('reported', 'hidden')`),
  ],
);

export const postMedia = pgTable(
  "post_media",
  {
    id: uuid("id").primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    keyBase: text("key_base").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    thumbhash: text("thumbhash"),
    bytes: integer("bytes").notNull(),
    status: text("status").notNull().default("pending"), // pending | ready | flagged | removed
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("post_media_post_idx").on(table.postId)],
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey(), // UUIDv7
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    asHandle: boolean("as_handle").notNull().default(false),
    body: text("body").notNull(),
    up: integer("up").notNull().default(1),
    down: integer("down").notNull().default(0),
    depth: integer("depth").notNull().default(0), // 0..2
    status: text("status").notNull().default("visible"), // visible | held | removed
    moderationStatus: text("moderation_status").notNull().default("approved"), // approved | reported | hidden | removed
    reportCount: integer("report_count").notNull().default(0), // open reports awaiting review
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("comments_post_visible_idx")
      .on(table.postId, table.createdAt)
      .where(sql`${table.status} = 'visible'`),
    index("comments_author_idx").on(table.authorId),
    index("comments_moderation_queue_idx")
      .on(table.moderationStatus, table.reportCount.desc())
      .where(sql`${table.moderationStatus} IN ('reported', 'hidden')`),
  ],
);

export const votes = pgTable(
  "votes",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // post | comment
    targetId: uuid("target_id").notNull(),
    value: integer("value").notNull(), // +1 | -1
    weight: real("weight").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.targetType, table.targetId] }),
    index("votes_target_idx").on(table.targetType, table.targetId),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // post | comment
    targetId: uuid("target_id").notNull(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(), // REPORT_REASONS in @bbhub/config
    detail: text("detail"), // the reporter's optional note
    weight: real("weight").notNull().default(1),
    status: text("status").notNull().default("open"), // open | upheld | dismissed
    handledBy: uuid("handled_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    handledAt: timestamp("handled_at", { withTimezone: true }),
  },
  (table) => [
    index("reports_campus_status_idx").on(table.campusId, table.status),
    uniqueIndex("reports_reporter_target_uidx").on(
      table.reporterId,
      table.targetType,
      table.targetId,
    ),
    index("reports_target_idx").on(table.targetType, table.targetId),
  ],
);

export const drops = pgTable(
  "drops",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id").references(() => campuses.id, { onDelete: "cascade" }), // null = weekly global drop
    question: text("question").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    crownCommentId: uuid("crown_comment_id"),
    crownPostId: uuid("crown_post_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("drops_campus_opens_idx").on(table.campusId, table.opensAt.desc())],
);

export const top10Snapshots = pgTable(
  "top10_snapshots",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id").references(() => campuses.id, { onDelete: "cascade" }),
    countryCode: text("country_code"),
    date: text("date").notNull(), // YYYY-MM-DD in local tz
    postIds: uuid("post_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("top10_campus_country_date_uidx").on(table.campusId, table.countryCode, table.date),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey(),
    actorId: uuid("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    reason: text("reason").notNull(),
    ipHash: text("ip_hash"),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("audit_log_at_idx").on(table.at.desc())],
);

/**
 * Append-only record of every moderation decision: the model's verdict on new content,
 * system transitions (report threshold, auto-hide, ban expiry) and every human action.
 * Admin-only. Item-level events never carry the author's id.
 */
export const moderationEvents = pgTable(
  "moderation_events",
  {
    id: uuid("id").primaryKey(), // UUIDv7
    campusId: uuid("campus_id").references(() => campuses.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(), // post | comment | user
    targetId: uuid("target_id").notNull(),
    source: text("source").notNull(), // model | system | human
    modelName: text("model_name"),
    modelVersion: text("model_version"),
    scores: jsonb("scores").$type<Record<string, number>>(),
    decision: text("decision").notNull(),
    actorId: uuid("actor_id"), // the admin, for human events
    reason: text("reason"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("moderation_events_target_idx").on(
      table.targetType,
      table.targetId,
      table.createdAt.desc(),
    ),
    index("moderation_events_created_idx").on(table.createdAt.desc()),
    index("moderation_events_decision_idx").on(table.decision, table.createdAt.desc()),
  ],
);

// ---------------------------------------------------------------------------
// Module tables (all scoped with campus_id)
// ---------------------------------------------------------------------------

export const messItems = pgTable(
  "mess_items",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    mealSlot: text("meal_slot").notNull(), // breakfast | lunch | snacks | dinner
    name: text("name").notNull(),
    serveDate: text("serve_date").notNull(),
    avgRating: real("avg_rating").notNull().default(0),
    ratingCount: integer("rating_count").notNull().default(0),
  },
  (table) => [index("mess_items_campus_date_idx").on(table.campusId, table.serveDate)],
);

export const messRatings = pgTable(
  "mess_ratings",
  {
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => messItems.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.itemId, table.userId] })],
);

export const wordleResults = pgTable(
  "wordle_results",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    gameDate: text("game_date").notNull(),
    guesses: integer("guesses").notNull(),
    solved: boolean("solved").notNull().default(false),
    grid: text("grid").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("wordle_campus_user_date_uidx").on(table.campusId, table.userId, table.gameDate),
  ],
);

export const hostelPoints = pgTable(
  "hostel_points",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    hostelName: text("hostel_name").notNull(),
    points: integer("points").notNull().default(0),
    weekKey: text("week_key").notNull(),
    reason: text("reason").notNull(),
    awardedAt: timestamp("awarded_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("hostel_points_campus_week_idx").on(table.campusId, table.weekKey)],
);

export const issueUpdates = pgTable(
  "issue_updates",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    status: text("status").notNull(), // open | acknowledged | in_progress | resolved
    note: text("note").notNull(),
    actorId: uuid("actor_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("issue_updates_post_idx").on(table.postId, table.createdAt)],
);

export const qnaQuestions = pgTable(
  "qna_questions",
  {
    id: uuid("id").primaryKey(),
    campusId: uuid("campus_id")
      .notNull()
      .references(() => campuses.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    applicantLabel: text("applicant_label").notNull().default("Prospective student"),
    answerCount: integer("answer_count").notNull().default(0),
    topAnswerPostId: uuid("top_answer_post_id"),
    status: text("status").notNull().default("visible"), // visible | held | removed
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("qna_campus_idx").on(table.campusId, table.createdAt.desc())],
);

// ---------------------------------------------------------------------------
// Ingestion Staging & Fuzzy Match Review Queue
// ---------------------------------------------------------------------------

export const stagingCampuses = pgTable(
  "staging_campuses",
  {
    id: uuid("id").primaryKey(),
    source: text("source").notNull(), // openalex | ror | hipo | wikidata | aishe
    externalId: text("external_id").notNull(),
    rawName: text("raw_name").notNull(),
    countryCode: text("country_code").notNull().default("IN"),
    city: text("city"),
    domains: text("domains")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    payload: jsonb("payload").notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("staging_source_ext_uidx").on(table.source, table.externalId)],
);

export const campusFuzzyQueue = pgTable(
  "campus_fuzzy_queue",
  {
    id: uuid("id").primaryKey(),
    stagingId: uuid("staging_id")
      .notNull()
      .references(() => stagingCampuses.id, { onDelete: "cascade" }),
    candidateCampusId: uuid("candidate_campus_id").references(() => campuses.id, {
      onDelete: "set null",
    }),
    similarity: real("similarity").notNull().default(0),
    status: text("status").notNull().default("pending"), // pending | merged | created_new | rejected
    reviewedBy: uuid("reviewed_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("campus_fuzzy_status_idx").on(table.status)],
);

export const campusImportRuns = pgTable("campus_import_runs", {
  id: uuid("id").primaryKey(),
  source: text("source").notNull(),
  mode: text("mode").notNull().default("dry_run"), // dry_run | applied
  rawArchiveKey: text("raw_archive_key"),
  summary: jsonb("summary")
    .$type<{ newCount: number; changedCount: number; conflictCount: number }>()
    .notNull(),
  actorId: uuid("actor_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Two-admin approval gate before a super_admin can resolve an anonymous author for a legal request.
 */
export const legalRevealRequests = pgTable("legal_reveal_requests", {
  id: uuid("id").primaryKey(),
  targetType: text("target_type").notNull(), // post | comment
  targetId: uuid("target_id").notNull(),
  requestedBy: uuid("requested_by").notNull(),
  approvedBy: uuid("approved_by"),
  legalReference: text("legal_reference").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending_second_admin"), // pending_second_admin | approved | rejected
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});
