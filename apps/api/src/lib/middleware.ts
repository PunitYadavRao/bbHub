import { hashDailyIp, hashSessionToken, isStaffRole } from "@bbhub/auth";
import { getDb, schema } from "@bbhub/db";
import { and, eq, gt } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import type { Context, Next } from "hono";
import { getSecrets } from "./dto.js";
import { getHotStore } from "./store.js";

export const SESSION_COOKIE_NAME = "bbhub_session";

export type ActorMembership = {
  campusId: string;
  campusSlug: string;
  campusName: string;
  method: string;
  kind: string;
  vouchRestrictedUntil: Date | null;
  isPrimary: boolean;
};

export type ActorContext = {
  userId: string;
  handle: string | null;
  role: string;
  status: string;
  trustLevel: number;
  karma: number;
  createdAt: Date;
  memberships: ActorMembership[];
};

export type ApiBindings = {
  MEDIA_BUCKET?: R2Bucket;
  PRIVATE_BUCKET?: R2Bucket;
  MEDIA_QUEUE?: { send(message: unknown): Promise<void> };
  NOTIFIER_QUEUE?: { send(message: unknown): Promise<void> };
  DROP_ROOM?: DurableObjectNamespace;
};

export type ApiEnv = {
  Bindings: ApiBindings;
  Variables: {
    actor: ActorContext | null;
    ipHash: string;
  };
};

export function getClientIp(c: Context): string {
  return (
    c.req.header("cf-connecting-ip") ??
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "127.0.0.1"
  );
}

export async function sessionMiddleware(c: Context<ApiEnv>, next: Next) {
  const secrets = getSecrets();
  c.set("ipHash", hashDailyIp(getClientIp(c), secrets.ipSalt));

  const authHeader = c.req.header("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  const cookieToken = getCookie(c, SESSION_COOKIE_NAME);
  const rawToken = bearerToken || cookieToken;

  if (!rawToken) {
    c.set("actor", null);
    return next();
  }

  const db = getDb();
  const tokenHash = hashSessionToken(rawToken, secrets.betterAuthSecret);
  const now = new Date();

  const rows = await db
    .select({
      userId: schema.users.id,
      handle: schema.users.handle,
      role: schema.users.role,
      status: schema.users.status,
      trustLevel: schema.users.trustLevel,
      karma: schema.users.karma,
      createdAt: schema.users.createdAt,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, tokenHash), gt(schema.sessions.expiresAt, now)))
    .limit(1);

  const user = rows[0];
  if (!user || user.status === "banned") {
    c.set("actor", null);
    return next();
  }

  const memberships = await db
    .select({
      campusId: schema.memberships.campusId,
      campusSlug: schema.campuses.slug,
      campusName: schema.campuses.name,
      method: schema.memberships.method,
      kind: schema.memberships.kind,
      vouchRestrictedUntil: schema.memberships.vouchRestrictedUntil,
      isPrimary: schema.memberships.isPrimary,
    })
    .from(schema.memberships)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.memberships.campusId))
    .where(and(eq(schema.memberships.userId, user.userId), gt(schema.memberships.expiresAt, now)));

  c.set("actor", {
    ...user,
    memberships,
  });

  return next();
}

export async function requireVerified(c: Context<ApiEnv>, next: Next) {
  const actor = c.get("actor");
  if (!actor) {
    return c.json({ error: "Verification required. Sign in with your college email." }, 401);
  }
  if (actor.status === "banned" || actor.status === "limited") {
    return c.json({ error: "Your account is currently restricted." }, 403);
  }
  return next();
}

export function assertCampusMember(actor: ActorContext, campusId: string): ActorMembership | null {
  return actor.memberships.find((m) => m.campusId === campusId) ?? null;
}

export async function requireAdmin(c: Context<ApiEnv>, next: Next) {
  const actor = c.get("actor");
  if (!actor) {
    return c.json({ error: "Admin authentication required." }, 401);
  }

  // In production behind Cloudflare Access, also verify Cf-Access-Authenticated-User-Email header
  if (process.env.CLOUDFLARE_ACCESS_AUD) {
    const cfAssertion = c.req.header("cf-access-jwt-assertion");
    if (!cfAssertion) {
      return c.json({ error: "Cloudflare Access assertion missing." }, 403);
    }
  }

  if (!isStaffRole(actor.role) && actor.role !== "campus_mod") {
    return c.json({ error: "Insufficient permissions." }, 403);
  }

  return next();
}

export function rateLimit(bucket: string, maxRequests: number, windowSec: number) {
  return async (c: Context<ApiEnv>, next: Next) => {
    const store = getHotStore();
    const actor = c.get("actor");
    const identity = actor ? `u:${actor.userId}` : `ip:${c.get("ipHash")}`;
    const count = await store.incrWindow(`rl:${bucket}:${identity}`, windowSec);
    if (count > maxRequests) {
      return c.json({ error: "Too many requests. Please slow down." }, 429);
    }
    return next();
  };
}
