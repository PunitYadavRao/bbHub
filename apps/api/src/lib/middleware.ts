import { hashDailyIp, hashSessionToken } from "@bbhub/auth";
import { type AdminAccessLevel, hasAdminRole } from "@bbhub/config";
import { type BbhubDb, getDb, schema } from "@bbhub/db";
import { and, eq, gt, lte } from "drizzle-orm";
import { getCookie } from "hono/cookie";
import type { Context, Next } from "hono";
import { getSecrets } from "./dto.js";
import { recordModerationEvent } from "./moderation-events.js";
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
      bannedUntil: schema.users.bannedUntil,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, tokenHash), gt(schema.sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) {
    c.set("actor", null);
    return next();
  }
  const { bannedUntil, ...user } = row;

  if (user.status === "banned") {
    // A banned account acts as signed out. A ban with an end date lifts itself on the
    // first request after it ends.
    if (!bannedUntil || bannedUntil > now || !(await liftExpiredBan(db, user.userId, now))) {
      c.set("actor", null);
      return next();
    }
    user.status = "active";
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

/** Returns true when this call lifted the ban (another request may have done it first). */
async function liftExpiredBan(db: BbhubDb, userId: string, now: Date): Promise<boolean> {
  const lifted = await db
    .update(schema.users)
    .set({ status: "active", bannedUntil: null, banReason: null, updatedAt: now })
    .where(
      and(
        eq(schema.users.id, userId),
        eq(schema.users.status, "banned"),
        lte(schema.users.bannedUntil, now),
      ),
    )
    .returning({ id: schema.users.id });
  if (lifted.length === 0) return false;
  await recordModerationEvent(db, {
    targetType: "user",
    targetId: userId,
    source: "system",
    decision: "ban_expired",
  });
  return true;
}

/**
 * The one server-side gate for every /admin route. The actor's role and status were read
 * from the database by sessionMiddleware on this request, so hiding UI is never what
 * protects admin data. `level` narrows who may pass (see ADMIN_ACCESS in @bbhub/config).
 */
export function requireAdmin(level: AdminAccessLevel = "panel") {
  return async (c: Context<ApiEnv>, next: Next) => {
    const actor = c.get("actor");
    if (!actor) {
      return c.json({ error: "Admin authentication required." }, 401);
    }

    // In production behind Cloudflare Access, also require the Access assertion header.
    if (process.env.CLOUDFLARE_ACCESS_AUD) {
      const cfAssertion = c.req.header("cf-access-jwt-assertion");
      if (!cfAssertion) {
        return c.json({ error: "Cloudflare Access assertion missing." }, 403);
      }
    }

    if (actor.status !== "active" || !hasAdminRole(actor.role, level)) {
      return c.json({ error: "Insufficient permissions." }, 403);
    }

    return next();
  };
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
