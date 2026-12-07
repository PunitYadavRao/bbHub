/**
 * Database-backed test harness. Integration tests run only when BBHUB_TEST_DATABASE_URL is set
 * (a Neon dev branch or a throwaway local Postgres) and never fall back to DATABASE_URL, so a
 * plain `pnpm test` can never touch a real database.
 */
import { randomBytes } from "node:crypto";
import { hashSessionToken } from "@bbhub/auth";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { inArray } from "drizzle-orm";
import { getSecrets } from "../lib/dto.js";

export const TEST_DATABASE_URL = process.env.BBHUB_TEST_DATABASE_URL ?? "";
export const hasTestDatabase = TEST_DATABASE_URL.length > 0;

if (hasTestDatabase) {
  // Must happen before the first getDb() call, which caches the connection.
  process.env.DATABASE_URL = TEST_DATABASE_URL;
}

export type TestUser = {
  id: string;
  token: string;
  headers: Record<string, string>;
};

export class Fixture {
  readonly campusIds: string[] = [];
  readonly userIds: string[] = [];

  async campus(): Promise<{ id: string; slug: string }> {
    const id = uuidv7();
    const slug = `itest-${id.slice(-12)}`;
    await getDb()
      .insert(schema.campuses)
      .values({ id, slug, name: `Integration Test ${slug}`, status: "live" });
    this.campusIds.push(id);
    return { id, slug };
  }

  async user(
    opts: {
      campusId?: string;
      role?: string;
      status?: string;
      trustLevel?: number;
      handle?: string;
    } = {},
  ): Promise<TestUser> {
    const db = getDb();
    const id = uuidv7();
    await db.insert(schema.users).values({
      id,
      emailHmac: `itest-${id}`,
      handle: opts.handle ?? null,
      role: opts.role ?? "user",
      status: opts.status ?? "active",
      trustLevel: opts.trustLevel ?? 2,
    });
    this.userIds.push(id);

    if (opts.campusId) {
      await db.insert(schema.memberships).values({
        id: uuidv7(),
        userId: id,
        campusId: opts.campusId,
        method: "google",
        expiresAt: new Date(Date.now() + 86_400_000),
      });
    }

    const token = randomBytes(24).toString("hex");
    await db.insert(schema.sessions).values({
      id: uuidv7(),
      userId: id,
      tokenHash: hashSessionToken(token, getSecrets().betterAuthSecret),
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    return {
      id,
      token,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    };
  }

  /** Inserts a visible post directly, bypassing the API. */
  async post(campusId: string, authorId: string, body = "fixture post"): Promise<string> {
    const id = uuidv7();
    await getDb().insert(schema.posts).values({ id, campusId, authorId, body });
    return id;
  }

  /** Inserts a visible comment directly, bypassing the API. */
  async comment(postId: string, campusId: string, authorId: string, body = "fixture reply") {
    const id = uuidv7();
    await getDb().insert(schema.comments).values({ id, postId, campusId, authorId, body });
    return id;
  }

  async cleanup() {
    const db = getDb();
    if (this.userIds.length > 0) {
      await db
        .delete(schema.moderationEvents)
        .where(inArray(schema.moderationEvents.targetId, this.userIds));
    }
    if (this.campusIds.length > 0) {
      // Cascades to posts, comments, reports, memberships and campus-scoped moderation events.
      await db.delete(schema.campuses).where(inArray(schema.campuses.id, this.campusIds));
    }
    if (this.userIds.length > 0) {
      await db.delete(schema.auditLog).where(inArray(schema.auditLog.actorId, this.userIds));
      await db.delete(schema.users).where(inArray(schema.users.id, this.userIds));
    }
  }
}

/** Every user id the fixture created, for "no real ids leak" assertions. */
export function containsAnyId(payload: unknown, ids: string[]): string[] {
  const text = JSON.stringify(payload);
  return ids.filter((id) => text.includes(id));
}
