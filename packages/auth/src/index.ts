import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  DISPOSABLE_DOMAIN_SAMPLES,
  FREE_EMAIL_DOMAINS,
  USER_ROLES,
  type UserRole,
} from "@bbhub/config";
import disposableDomains from "disposable-email-domains" with { type: "json" };
import { parse } from "tldts";

const DISPOSABLE_SET = new Set<string>([
  ...(Array.isArray(disposableDomains) ? (disposableDomains as string[]) : []),
  ...DISPOSABLE_DOMAIN_SAMPLES,
]);

// ---------------------------------------------------------------------------
// Privacy-preserving cryptographic primitives
// ---------------------------------------------------------------------------

/**
 * Computes email_hmac = HMAC-SHA256(lower(email), server pepper).
 * Raw emails are NEVER saved to Postgres.
 */
export function computeEmailHmac(email: string, pepper: string): string {
  return createHmac("sha256", pepper).update(email.trim().toLowerCase()).digest("hex");
}

export function hashOtpCode(code: string, emailHmac: string, pepper: string): string {
  return createHmac("sha256", pepper).update(`${emailHmac}:${code.trim()}`).digest("hex");
}

export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Daily-rotated salted IP hash so raw IPs are never persisted for abuse limits.
 */
export function hashDailyIp(ip: string, salt: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  return createHmac("sha256", salt).update(`${day}:${ip.trim()}`).digest("hex").slice(0, 32);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string, secret: string): string {
  return createHmac("sha256", secret).update(`session:${token}`).digest("hex");
}

// ---------------------------------------------------------------------------
// Thread Aliases ("Blue Lantern 7")
// ---------------------------------------------------------------------------

export const ALIAS_ADJECTIVES = [
  "Cosmic",
  "Silent",
  "Velvet",
  "Midnight",
  "Lazy",
  "Sleepy",
  "Turbo",
  "Neon",
  "Rapid",
  "Quiet",
  "Golden",
  "Crimson",
  "Lucky",
  "Fuzzy",
  "Witty",
  "Brave",
  "Mellow",
  "Stormy",
  "Frosty",
  "Sunny",
  "Swift",
  "Cheeky",
  "Chill",
  "Sneaky",
  "Clever",
  "Wild",
  "Calm",
  "Bold",
  "Shy",
  "Jolly",
  "Rusty",
  "Pixel",
  "Electric",
  "Hidden",
  "Lunar",
  "Solar",
  "Misty",
  "Cozy",
  "Zesty",
  "Nimble",
  "Blue",
  "Amber",
  "Silver",
  "Emerald",
] as const;

export const ALIAS_NOUNS = [
  "Panda",
  "Hawk",
  "Chai",
  "Maggi",
  "Lantern",
  "Falcon",
  "Otter",
  "Nebula",
  "Cipher",
  "Owl",
  "Bench",
  "Spark",
  "Samosa",
  "Tiger",
  "Comet",
  "Koala",
  "Raven",
  "Mango",
  "Pebble",
  "Rocket",
  "Walrus",
  "Parrot",
  "Biscuit",
  "Dosa",
  "Fox",
  "Lynx",
  "Penguin",
  "Badger",
  "Cactus",
  "Meteor",
  "Gecko",
  "Quokka",
  "Yak",
  "Sparrow",
  "Turtle",
  "Wombat",
  "Jalebi",
  "Paratha",
  "Lassi",
  "Kite",
] as const;

/**
 * Deterministic thread alias: HMAC(secret, userId + postId) picks Adjective + Noun + 1..99.
 * Same student gets the same alias inside one thread and an unlinkable one in every other.
 */
export function threadAlias(userId: string, postId: string, secret: string): string {
  const hash = createHmac("sha256", secret).update(`${postId}:${userId}`).digest();
  const adj = ALIAS_ADJECTIVES[hash.readUInt16BE(0) % ALIAS_ADJECTIVES.length] ?? "Blue";
  const noun = ALIAS_NOUNS[hash.readUInt16BE(2) % ALIAS_NOUNS.length] ?? "Lantern";
  const num = ((hash[4] ?? 0) % 99) + 1;
  return `${adj} ${noun} ${num}`;
}

// ---------------------------------------------------------------------------
// Handle Validation (3..20 chars, a-z 0-9 _, reserved & profanity blocked)
// ---------------------------------------------------------------------------

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;

const RESERVED_HANDLES = new Set([
  "admin",
  "moderator",
  "mod",
  "bbhub",
  "backbencher",
  "staff",
  "official",
  "support",
  "grievance",
  "dean",
  "warden",
  "registrar",
  "security",
  "faculty",
  "professor",
  "system",
  "root",
  "help",
  "api",
  "www",
]);

const BLOCKED_HANDLE_WORDS = [
  "fuck",
  "shit",
  "bitch",
  "cunt",
  "dick",
  "pussy",
  "slut",
  "whore",
  "rape",
  "nigger",
  "nigga",
  "fag",
  "retard",
  "chutiya",
  "chutia",
  "bhenchod",
  "madarchod",
  "gaand",
  "gandu",
  "lund",
  "randi",
  "harami",
  "bsdk",
  "lodu",
];

export function normalizeHandle(raw: string): string {
  return raw.trim().toLowerCase();
}

export type HandleCheckResult = { valid: true } | { valid: false; reason: string };

export function validateHandleFormat(raw: string): HandleCheckResult {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const squashed = lower.replace(/_/g, "");

  if (trimmed.length < HANDLE_MIN || trimmed.length > HANDLE_MAX) {
    return { valid: false, reason: `Handle must be ${HANDLE_MIN}–${HANDLE_MAX} characters.` };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return { valid: false, reason: "Only letters, numbers, and _ are allowed." };
  }
  if (!/[a-zA-Z]/.test(trimmed)) {
    return { valid: false, reason: "Include at least one letter." };
  }
  if (/\d{6,}/.test(squashed)) {
    return { valid: false, reason: "Roll numbers and phone numbers are not allowed." };
  }
  const tokens = lower.split(/[_\d]+/).filter(Boolean);
  for (const reserved of RESERVED_HANDLES) {
    if (tokens.includes(reserved) || squashed === reserved) {
      return { valid: false, reason: "That handle is reserved." };
    }
  }
  for (const blocked of BLOCKED_HANDLE_WORDS) {
    if (tokens.includes(blocked) || squashed.includes(blocked)) {
      return { valid: false, reason: "Please pick a cleaner handle." };
    }
  }
  return { valid: true };
}

export function generateCandidateHandles(count = 4): string[] {
  const handles = new Set<string>();
  while (handles.size < count) {
    const adj = ALIAS_ADJECTIVES[randomInt(ALIAS_ADJECTIVES.length)]?.toLowerCase() ?? "blue";
    const noun = ALIAS_NOUNS[randomInt(ALIAS_NOUNS.length)]?.toLowerCase() ?? "lantern";
    const num = String(randomInt(10, 99));
    handles.add(`${adj}_${noun}_${num}`.slice(0, HANDLE_MAX));
  }
  return [...handles];
}

// ---------------------------------------------------------------------------
// Domain Guard & Registrable Domain (eTLD+1) Matching via tldts
// ---------------------------------------------------------------------------

export function extractEmailDomain(email: string): string | null {
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const domain = parts[1];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return null;
  return domain;
}

export function getRegistrableDomain(domainOrHost: string): string | null {
  const parsed = parse(domainOrHost.trim().toLowerCase());
  return parsed.domain ?? null;
}

export function isBlockedPersonalOrDisposableDomain(domain: string): boolean {
  const clean = domain.trim().toLowerCase();
  const root = getRegistrableDomain(clean) ?? clean;
  return (
    FREE_EMAIL_DOMAINS.has(clean) ||
    FREE_EMAIL_DOMAINS.has(root) ||
    DISPOSABLE_SET.has(clean) ||
    DISPOSABLE_SET.has(root)
  );
}

export function domainMatchesAllowed(domain: string, allowedDomain: string): boolean {
  const d = domain.trim().toLowerCase();
  const a = allowedDomain.trim().toLowerCase().replace(/^\.+/, "");
  return d === a || d.endsWith(`.${a}`);
}

// ---------------------------------------------------------------------------
// Turnstile Server Verification
// ---------------------------------------------------------------------------

export async function verifyTurnstileToken(options: {
  token?: string;
  secretKey?: string;
  remoteIp?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { token, secretKey, remoteIp } = options;
  if (!secretKey) {
    // Local dev / test environment without Turnstile secret configured
    return { ok: true };
  }
  if (!token) {
    return { ok: false, error: "Turnstile verification required." };
  }

  const form = new URLSearchParams();
  form.set("secret", secretKey);
  form.set("response", token);
  if (remoteIp) form.set("remoteip", remoteIp);

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    return { ok: false, error: "Turnstile verification failed." };
  }
  const data = (await res.json()) as { success?: boolean };
  return data.success ? { ok: true } : { ok: false, error: "Bot check failed." };
}

// ---------------------------------------------------------------------------
// Role & Scope Helpers
// ---------------------------------------------------------------------------

export function isStaffRole(role: string): boolean {
  return role === "super_admin" || role === "staff" || role === "data_editor";
}

export function isValidRole(role: string): role is UserRole {
  return (USER_ROLES as readonly string[]).includes(role);
}

export function canModerateCampus(
  actor: { role: string; modCampusIds?: string[] },
  campusId: string,
): boolean {
  if (actor.role === "super_admin" || actor.role === "staff") return true;
  if (actor.role === "campus_mod") {
    return (actor.modCampusIds ?? []).includes(campusId);
  }
  return false;
}

export * from "./better-auth.js";
