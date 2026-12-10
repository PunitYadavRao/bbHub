export * from "./moderation.js";

export const PORTS = {
  web: 3000,
  admin: 3001,
  api: 4000,
  mediaWorker: 4101,
  rankerWorker: 4102,
  schedulerWorker: 4103,
  notifierWorker: 4104,
  postgres: 5432,
  redis: 6379,
  mailpitSmtp: 1025,
  mailpitUi: 8025,
} as const;

export const DEFAULT_UNLOCK_THRESHOLD = 10;

export const CAMPUS_TYPES = ["university", "college", "standalone"] as const;
export type CampusType = (typeof CAMPUS_TYPES)[number];

export const CAMPUS_STATUSES = ["seeded", "live", "paused", "hidden"] as const;
export type CampusStatus = (typeof CAMPUS_STATUSES)[number];

export const DOMAIN_KINDS = ["student", "staff", "alumni"] as const;
export type DomainKind = (typeof DOMAIN_KINDS)[number];

export const DOMAIN_STATUSES = ["active", "pending", "blocked"] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

export const USER_ROLES = ["super_admin", "staff", "data_editor", "campus_mod", "user"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "limited", "shadowbanned", "banned"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Who may use which part of the admin dashboard. The API enforces these on the server in
 * requireAdmin(level), reading the role from the database on every request; the admin UI
 * only uses them to decide which links to show.
 */
export const ADMIN_ACCESS = {
  /** Can open the dashboard at all. */
  panel: ["super_admin", "staff", "data_editor", "campus_mod"],
  /** Can review reports and act on posts, comments and their authors (campus mods: own campus). */
  moderation: ["super_admin", "staff", "campus_mod"],
  /** Site-wide staff: users and roles, the audit log. */
  staff: ["super_admin", "staff"],
  /** Can see the sign-in email behind an account and everything it posted and reported. */
  identity: ["super_admin"],
} as const satisfies Record<string, readonly UserRole[]>;
export type AdminAccessLevel = keyof typeof ADMIN_ACCESS;

export function hasAdminRole(role: string, level: AdminAccessLevel = "panel"): boolean {
  return (ADMIN_ACCESS[level] as readonly string[]).includes(role);
}

export const VERIFICATION_METHODS = ["email", "google", "id_card", "vouch"] as const;
export type VerificationMethod = (typeof VERIFICATION_METHODS)[number];

export const POST_KINDS = ["text", "image", "poll", "drop_answer", "issue", "question"] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const POST_STATUSES = ["visible", "processing", "held", "removed"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const MODULE_KEYS = [
  "drop",
  "top-10",
  "mess",
  "wordle",
  "hostel-league",
  "issues",
  "qna",
  "bench-wars",
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

export const FEED_SORTS = ["hot", "today", "latest", "top"] as const;
export type FeedSort = (typeof FEED_SORTS)[number];

export type TrustLevelConfig = {
  level: 0 | 1 | 2 | 3;
  postsPerDay: number;
  commentsPerHour: number;
  votesPerHour: number;
  imagesPerDay: number;
  imagesAllowedAfterHours: number;
  linksAllowed: boolean;
  reportsPerDay: number;
  voteWeight: number;
};

export const TRUST_LEVELS: Record<0 | 1 | 2 | 3, TrustLevelConfig> = {
  0: {
    level: 0,
    postsPerDay: 3,
    commentsPerHour: 20,
    votesPerHour: 100,
    imagesPerDay: 8,
    imagesAllowedAfterHours: 24,
    linksAllowed: false,
    reportsPerDay: 10,
    voteWeight: 0.25,
  },
  1: {
    level: 1,
    postsPerDay: 10,
    commentsPerHour: 40,
    votesPerHour: 150,
    imagesPerDay: 16,
    imagesAllowedAfterHours: 0,
    linksAllowed: true,
    reportsPerDay: 20,
    voteWeight: 0.5,
  },
  2: {
    level: 2,
    postsPerDay: 30,
    commentsPerHour: 120,
    votesPerHour: 300,
    imagesPerDay: 60,
    imagesAllowedAfterHours: 0,
    linksAllowed: true,
    reportsPerDay: 50,
    voteWeight: 0.8,
  },
  3: {
    level: 3,
    postsPerDay: 30,
    commentsPerHour: 120,
    votesPerHour: 300,
    imagesPerDay: 60,
    imagesAllowedAfterHours: 0,
    linksAllowed: true,
    reportsPerDay: 50,
    voteWeight: 1.0,
  },
};

export function getTrustConfig(level: number): TrustLevelConfig {
  if (level >= 3) return TRUST_LEVELS[3];
  if (level === 2) return TRUST_LEVELS[2];
  if (level === 1) return TRUST_LEVELS[1];
  return TRUST_LEVELS[0];
}

export const OTP_CONFIG = {
  codeDigits: 6,
  ttlSeconds: 10 * 60,
  maxAttempts: 5,
  lockSeconds: 60 * 60,
  perEmailPerHour: 3,
  perIpPerHour: 10,
} as const;

export const RANKING_CONFIG = {
  campusHalfLifeSec: 45_000, // 12.5 hours
  globalHalfLifeSec: 21_600, // 6 hours
  epochSec: 1_733_097_600, // Dec 2, 2024 UTC baseline
  globalMinFirstHourVotes: 5,
  globalFairnessFactor: 0.35,
  maxCommentDepth: 2,
  maxImagesPerPost: 4,
  maxImageBytesOriginal: 5 * 1024 * 1024,
  sessionTtlDays: 90,
} as const;

export const FREE_EMAIL_DOMAINS = new Set<string>([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.co.uk",
  "ymail.com",
  "rocketmail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "pm.me",
  "aol.com",
  "zoho.com",
  "zohomail.in",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "yandex.com",
  "yandex.ru",
  "rediffmail.com",
  "tutanota.com",
  "tuta.io",
  "fastmail.com",
  "hey.com",
  "duck.com",
  "inbox.com",
]);

export const DISPOSABLE_DOMAIN_SAMPLES = new Set<string>([
  "mailinator.com",
  "guerrillamail.com",
  "tempmail.com",
  "10minutemail.com",
  "yopmail.com",
  "trashmail.com",
  "throwawaymail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "temp-mail.org",
  "mohmal.com",
]);

export const CACHE_HEADERS = {
  // Not cached: a cached copy hid new posts, replies and votes until it expired.
  feed: "private, no-store",
  post: "private, no-store",
  campusMeta: "public, s-maxage=86400, stale-while-revalidate=86400",
  // Headline counts on the landing page: a minute stale is fine.
  stats: "public, s-maxage=60, stale-while-revalidate=300",
  privateNoStore: "private, no-store",
} as const;
