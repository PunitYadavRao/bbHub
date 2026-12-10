import { computeEmailHmac } from "@bbhub/auth";
import { runIngestion } from "@bbhub/campus-data";
import {
  adminCampusMergeSchema,
  adminCampusModuleToggleSchema,
  adminCampusPatchSchema,
  adminDomainDecisionSchema,
  adminDropCreateSchema,
  adminImportRunSchema,
  adminLegalRevealApproveSchema,
  adminLegalRevealRequestSchema,
  adminUserUpdateSchema,
  adminUsersListQuerySchema,
  adminVerificationDecisionSchema,
} from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getSecrets, toCampusSummary } from "../lib/dto.js";
import { hasAdminRole } from "@bbhub/config";
import { writeAudit as writeAuditRow } from "../lib/admin-scope.js";
import { type ActorContext, type ApiEnv, requireAdmin } from "../lib/middleware.js";
import { recordModerationEvent } from "../lib/moderation-events.js";
import { readSignInEmails } from "../lib/user-emails.js";
import { adminModerationRoute } from "./admin-moderation.js";

export const adminRoute = new Hono<ApiEnv>();

adminRoute.use("*", requireAdmin());
adminRoute.route("/moderation", adminModerationRoute);

function getModCampusScope(actor: ActorContext): string | null {
  if (actor.role === "super_admin" || actor.role === "staff" || actor.role === "data_editor") {
    return null;
  }
  return actor.memberships[0]?.campusId ?? "__none__";
}

function isStaffOnly(actor: ActorContext): boolean {
  return actor.role === "super_admin" || actor.role === "staff";
}

function writeAudit(params: Parameters<typeof writeAuditRow>[1]) {
  return writeAuditRow(getDb(), params);
}

adminRoute.get("/campuses", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const q = (c.req.query("q") ?? "").trim();
  const db = getDb();

  const rows = await db
    .select()
    .from(schema.campuses)
    .where(
      and(
        scope ? eq(schema.campuses.id, scope) : undefined,
        q ? sql`${schema.campuses.name} ILIKE ${`%${q}%`}` : undefined,
      ),
    )
    .orderBy(desc(schema.campuses.memberCount), schema.campuses.name)
    .limit(100);

  return c.json({ campuses: rows.map(toCampusSummary) });
});

adminRoute.patch("/campuses/:id", zValidator("json", adminCampusPatchSchema), async (c) => {
  const id = c.req.param("id");
  const input = c.req.valid("json");
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  if (scope && scope !== id) return c.json({ error: "Forbidden for this campus" }, 403);
  if (scope && input.status !== undefined) {
    return c.json({ error: "Only staff can change campus live/seeded status." }, 403);
  }

  const db = getDb();
  const [before] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.id, id))
    .limit(1);
  if (!before) return c.json({ error: "Campus not found" }, 404);

  const patchFields: Partial<typeof schema.campuses.$inferInsert> = { updatedAt: new Date() };
  const overrideEntries: Array<{ field: string; value: unknown }> = [];

  if (input.name !== undefined) {
    patchFields.name = input.name;
    overrideEntries.push({ field: "name", value: input.name });
  }
  if (input.shortName !== undefined) {
    patchFields.shortName = input.shortName;
    overrideEntries.push({ field: "shortName", value: input.shortName });
  }
  if (input.status !== undefined) {
    patchFields.status = input.status;
    overrideEntries.push({ field: "status", value: input.status });
  }
  if (input.tz !== undefined) {
    patchFields.tz = input.tz;
    overrideEntries.push({ field: "tz", value: input.tz });
  }
  if (input.unlockThreshold !== undefined) {
    patchFields.unlockThreshold = input.unlockThreshold;
  }

  const [after] = await db
    .update(schema.campuses)
    .set(patchFields)
    .where(eq(schema.campuses.id, id))
    .returning();

  for (const ov of overrideEntries) {
    await db
      .insert(schema.campusOverrides)
      .values({
        id: uuidv7(),
        campusId: id,
        field: ov.field,
        value: ov.value,
        editorId: actor.userId,
      })
      .onConflictDoUpdate({
        target: [schema.campusOverrides.campusId, schema.campusOverrides.field],
        set: { value: ov.value, editorId: actor.userId, at: new Date() },
      });
  }

  await writeAudit({
    actorId: actor.userId,
    action: "campus.update",
    targetType: "campus",
    targetId: id,
    before,
    after,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ campus: toCampusSummary(after!) });
});

/** Merge duplicate campus into canonical targetCampusId */
adminRoute.post("/campuses/:id/merge", zValidator("json", adminCampusMergeSchema), async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor) && actor.role !== "data_editor") {
    return c.json({ error: "Staff or data_editor required to merge campuses." }, 403);
  }
  const sourceId = c.req.param("id");
  const { targetCampusId, reason } = c.req.valid("json");
  if (sourceId === targetCampusId) return c.json({ error: "Cannot merge into self" }, 400);

  const db = getDb();
  const [source] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.id, sourceId))
    .limit(1);
  const [target] = await db
    .select()
    .from(schema.campuses)
    .where(eq(schema.campuses.id, targetCampusId))
    .limit(1);
  if (!source || !target) return c.json({ error: "Campus not found" }, 404);

  await db.transaction(async (tx) => {
    await tx
      .update(schema.campusDomains)
      .set({ campusId: targetCampusId })
      .where(eq(schema.campusDomains.campusId, sourceId));
    await tx
      .update(schema.posts)
      .set({ campusId: targetCampusId })
      .where(eq(schema.posts.campusId, sourceId));
    await tx
      .update(schema.comments)
      .set({ campusId: targetCampusId })
      .where(eq(schema.comments.campusId, sourceId));
    await tx
      .update(schema.qnaQuestions)
      .set({ campusId: targetCampusId })
      .where(eq(schema.qnaQuestions.campusId, sourceId));
    await tx
      .update(schema.campuses)
      .set({ status: "hidden", updatedAt: new Date() })
      .where(eq(schema.campuses.id, sourceId));
    await tx
      .update(schema.campuses)
      .set({
        memberCount: target.memberCount + source.memberCount,
        aliases: [...new Set([...target.aliases, source.name, ...source.aliases])],
        updatedAt: new Date(),
      })
      .where(eq(schema.campuses.id, targetCampusId));
  });

  await writeAudit({
    actorId: actor.userId,
    action: "campus.merge",
    targetType: "campus",
    targetId: `${sourceId}->${targetCampusId}`,
    before: source,
    after: { mergedInto: targetCampusId },
    reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ ok: true });
});

adminRoute.post(
  "/campuses/:id/modules",
  zValidator("json", adminCampusModuleToggleSchema),
  async (c) => {
    const id = c.req.param("id");
    const actor = c.get("actor")!;
    const scope = getModCampusScope(actor);
    if (scope && scope !== id) return c.json({ error: "Forbidden for this campus" }, 403);

    const input = c.req.valid("json");
    const db = getDb();

    await db
      .insert(schema.campusModules)
      .values({
        campusId: id,
        moduleKey: input.moduleKey,
        enabled: input.enabled,
        config: input.config,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [schema.campusModules.campusId, schema.campusModules.moduleKey],
        set: { enabled: input.enabled, config: input.config, updatedAt: new Date() },
      });

    await writeAudit({
      actorId: actor.userId,
      action: "campus.module.toggle",
      targetType: "campus_module",
      targetId: `${id}:${input.moduleKey}`,
      after: input,
      reason: input.reason,
      ipHash: c.get("ipHash"),
    });

    return c.json({ ok: true });
  },
);

adminRoute.get("/domains", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();
  const rows = await db
    .select({
      domain: schema.campusDomains.domain,
      campusId: schema.campusDomains.campusId,
      campusName: schema.campuses.name,
      kind: schema.campusDomains.kind,
      status: schema.campusDomains.status,
      source: schema.campusDomains.source,
      otpVerifiedCount: schema.campusDomains.otpVerifiedCount,
    })
    .from(schema.campusDomains)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.campusDomains.campusId))
    .where(scope ? eq(schema.campusDomains.campusId, scope) : undefined)
    .orderBy(schema.campusDomains.status, desc(schema.campusDomains.otpVerifiedCount))
    .limit(100);
  return c.json({ domains: rows });
});

adminRoute.patch("/domains/:domain", zValidator("json", adminDomainDecisionSchema), async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor) && actor.role !== "data_editor") {
    return c.json({ error: "Staff or data_editor required to approve/block domains." }, 403);
  }
  const domain = c.req.param("domain").toLowerCase();
  const input = c.req.valid("json");
  const db = getDb();

  const [before] = await db
    .select()
    .from(schema.campusDomains)
    .where(eq(schema.campusDomains.domain, domain))
    .limit(1);
  if (!before) return c.json({ error: "Domain not found" }, 404);

  const [after] = await db
    .update(schema.campusDomains)
    .set({
      status: input.status,
      kind: input.kind ?? before.kind,
    })
    .where(eq(schema.campusDomains.domain, domain))
    .returning();

  await writeAudit({
    actorId: actor.userId,
    action: "domain.decide",
    targetType: "campus_domain",
    targetId: domain,
    before,
    after,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ domain: after });
});

adminRoute.get("/verifications", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();
  const rows = await db
    .select({
      id: schema.verificationRequests.id,
      campusId: schema.verificationRequests.campusId,
      campusName: schema.campuses.name,
      method: schema.verificationRequests.method,
      proposedDomain: schema.verificationRequests.proposedDomain,
      evidenceKey: schema.verificationRequests.evidenceKey,
      vouchApprovals: schema.verificationRequests.vouchApprovals,
      note: schema.verificationRequests.note,
      status: schema.verificationRequests.status,
      createdAt: schema.verificationRequests.createdAt,
    })
    .from(schema.verificationRequests)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.verificationRequests.campusId))
    .where(scope ? eq(schema.verificationRequests.campusId, scope) : undefined)
    .orderBy(desc(schema.verificationRequests.createdAt))
    .limit(100);

  return c.json({ requests: rows });
});

adminRoute.post(
  "/verifications/:id/decide",
  zValidator("json", adminVerificationDecisionSchema),
  async (c) => {
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const actor = c.get("actor")!;
    const scope = getModCampusScope(actor);
    const db = getDb();

    const [reqRow] = await db
      .select()
      .from(schema.verificationRequests)
      .where(eq(schema.verificationRequests.id, id))
      .limit(1);
    if (!reqRow) return c.json({ error: "Verification request not found" }, 404);
    if (scope && reqRow.campusId !== scope) {
      return c.json({ error: "Forbidden for this campus" }, 403);
    }

    await db
      .update(schema.verificationRequests)
      .set({
        status: input.decision,
        reviewerId: actor.userId,
        reviewReason: input.reason,
        evidenceKey: null,
        decidedAt: new Date(),
      })
      .where(eq(schema.verificationRequests.id, id));

    if (input.decision === "approved") {
      if (reqRow.method === "domain_proposal" && reqRow.proposedDomain) {
        await db
          .update(schema.campusDomains)
          .set({ status: "active" })
          .where(eq(schema.campusDomains.domain, reqRow.proposedDomain));
      } else {
        await db
          .insert(schema.memberships)
          .values({
            id: uuidv7(),
            userId: reqRow.userId,
            campusId: reqRow.campusId,
            method: reqRow.method,
            kind: "student",
            expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
            isPrimary: true,
          })
          .onConflictDoNothing();
      }
    }

    await writeAudit({
      actorId: actor.userId,
      action: `verification.${input.decision}`,
      targetType: "verification_request",
      targetId: id,
      before: reqRow,
      after: { status: input.decision },
      reason: input.reason,
      ipHash: c.get("ipHash"),
    });

    return c.json({ ok: true });
  },
);

adminRoute.get("/users/lookup", requireAdmin("staff"), async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (!q) return c.json({ user: null });

  const db = getDb();
  const isEmail = q.includes("@");
  const [user] = await db
    .select({
      id: schema.users.id,
      handle: schema.users.handle,
      role: schema.users.role,
      status: schema.users.status,
      trustLevel: schema.users.trustLevel,
      karma: schema.users.karma,
      bannedUntil: schema.users.bannedUntil,
      banReason: schema.users.banReason,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(
      isEmail
        ? eq(schema.users.emailHmac, computeEmailHmac(q, getSecrets().emailPepper))
        : eq(schema.users.handle, q.replace(/^@/, "").toLowerCase()),
    )
    .limit(1);

  return c.json({ user: user ?? null });
});

const USERS_PAGE_SIZE = 25;

/** Staff list of sanctioned accounts or the admin team, newest change first. */
adminRoute.get(
  "/users",
  requireAdmin("staff"),
  zValidator("query", adminUsersListQuerySchema),
  async (c) => {
    const { view, page } = c.req.valid("query");
    const db = getDb();
    const where =
      view === "sanctioned" ? ne(schema.users.status, "active") : ne(schema.users.role, "user");
    const rows = await db
      .select({
        id: schema.users.id,
        handle: schema.users.handle,
        role: schema.users.role,
        status: schema.users.status,
        trustLevel: schema.users.trustLevel,
        bannedUntil: schema.users.bannedUntil,
        banReason: schema.users.banReason,
        updatedAt: schema.users.updatedAt,
        createdAt: schema.users.createdAt,
        campusName: sql<string | null>`(
          SELECT c.name FROM memberships m JOIN campuses c ON c.id = m.campus_id
          WHERE m.user_id = "users"."id" ORDER BY m.is_primary DESC LIMIT 1)`,
        total: sql<number>`count(*) OVER ()::int`,
      })
      .from(schema.users)
      .where(where)
      .orderBy(desc(schema.users.updatedAt))
      .limit(USERS_PAGE_SIZE)
      .offset((page - 1) * USERS_PAGE_SIZE);

    c.header("Cache-Control", "private, no-store");
    return c.json({
      view,
      page,
      pageSize: USERS_PAGE_SIZE,
      total: rows[0]?.total ?? 0,
      users: rows.map(({ total: _total, ...u }) => u),
    });
  },
);

const registeredQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  q: z.string().trim().max(254).optional(),
});

/**
 * Super admin: every registered account with its sign-in email and activity counts.
 * Accounts created before emails were kept show email null until they sign in again.
 */
adminRoute.get(
  "/users/registered",
  requireAdmin("identity"),
  zValidator("query", registeredQuerySchema),
  async (c) => {
    const actor = c.get("actor")!;
    const { page, q } = c.req.valid("query");
    const db = getDb();
    const where = !q
      ? undefined
      : q.includes("@")
        ? eq(schema.users.emailHmac, computeEmailHmac(q, getSecrets().emailPepper))
        : eq(schema.users.handle, q.replace(/^@/, "").toLowerCase());

    const [rows, [onFile]] = await Promise.all([
      db
        .select({
          id: schema.users.id,
          handle: schema.users.handle,
          role: schema.users.role,
          status: schema.users.status,
          createdAt: schema.users.createdAt,
          campusName: sql<string | null>`(
            SELECT c.name FROM memberships m JOIN campuses c ON c.id = m.campus_id
            WHERE m.user_id = "users"."id" ORDER BY m.is_primary DESC LIMIT 1)`,
          postCount: sql<number>`(SELECT count(*)::int FROM posts p WHERE p.author_id = "users"."id")`,
          commentCount: sql<number>`(
            SELECT count(*)::int FROM comments cm WHERE cm.author_id = "users"."id")`,
          reportsFiled: sql<number>`(
            SELECT count(*)::int FROM reports r WHERE r.reporter_id = "users"."id")`,
          total: sql<number>`count(*) OVER ()::int`,
        })
        .from(schema.users)
        .where(where)
        .orderBy(desc(schema.users.createdAt))
        .limit(USERS_PAGE_SIZE)
        .offset((page - 1) * USERS_PAGE_SIZE),
      db.select({ n: sql<number>`count(*)::int` }).from(schema.userEmails),
    ]);

    const emails = await readSignInEmails(
      db,
      rows.map((r) => r.id),
    );
    await writeAudit({
      actorId: actor.userId,
      action: "identity.list_emails",
      targetType: "user",
      targetId: "registered",
      after: { page, searched: Boolean(q), shown: rows.length },
      reason: "Viewed the registered accounts list with emails",
      ipHash: c.get("ipHash"),
    });

    c.header("Cache-Control", "private, no-store");
    return c.json({
      page,
      pageSize: USERS_PAGE_SIZE,
      total: rows[0]?.total ?? 0,
      emailsOnFile: onFile?.n ?? 0,
      users: rows.map(({ total: _total, ...u }) => ({ ...u, email: emails.get(u.id) ?? null })),
    });
  },
);

const ACTIVITY_LIMIT = 100;

/** Super admin: one account's email, and everything it posted, commented and reported. */
adminRoute.get("/users/:id/activity", requireAdmin("identity"), async (c) => {
  const actor = c.get("actor")!;
  const id = c.req.param("id") ?? "";
  if (!z.string().uuid().safeParse(id).success) return c.json({ error: "User not found" }, 404);
  const db = getDb();

  const [user] = await db
    .select({
      id: schema.users.id,
      handle: schema.users.handle,
      role: schema.users.role,
      status: schema.users.status,
      createdAt: schema.users.createdAt,
    })
    .from(schema.users)
    .where(eq(schema.users.id, id))
    .limit(1);
  if (!user) return c.json({ error: "User not found" }, 404);

  const [emails, posts, comments, reports] = await Promise.all([
    readSignInEmails(db, [id]),
    db
      .select({
        id: schema.posts.id,
        campusSlug: schema.campuses.slug,
        kind: schema.posts.kind,
        title: schema.posts.title,
        body: schema.posts.body,
        status: schema.posts.status,
        moderationStatus: schema.posts.moderationStatus,
        reportCount: schema.posts.reportCount,
        createdAt: schema.posts.createdAt,
      })
      .from(schema.posts)
      .innerJoin(schema.campuses, eq(schema.campuses.id, schema.posts.campusId))
      .where(eq(schema.posts.authorId, id))
      .orderBy(desc(schema.posts.createdAt))
      .limit(ACTIVITY_LIMIT),
    db
      .select({
        id: schema.comments.id,
        postId: schema.comments.postId,
        campusSlug: schema.campuses.slug,
        body: schema.comments.body,
        status: schema.comments.status,
        moderationStatus: schema.comments.moderationStatus,
        reportCount: schema.comments.reportCount,
        createdAt: schema.comments.createdAt,
      })
      .from(schema.comments)
      .innerJoin(schema.campuses, eq(schema.campuses.id, schema.comments.campusId))
      .where(eq(schema.comments.authorId, id))
      .orderBy(desc(schema.comments.createdAt))
      .limit(ACTIVITY_LIMIT),
    db
      .select({
        id: schema.reports.id,
        targetType: schema.reports.targetType,
        targetId: schema.reports.targetId,
        reason: schema.reports.reason,
        note: schema.reports.detail,
        status: schema.reports.status,
        createdAt: schema.reports.createdAt,
        excerpt: sql<string | null>`CASE ${schema.reports.targetType}
          WHEN 'post' THEN (SELECT left(coalesce(p.title, p.body), 160) FROM posts p
                            WHERE p.id = ${schema.reports.targetId})
          ELSE (SELECT left(cm.body, 160) FROM comments cm WHERE cm.id = ${schema.reports.targetId})
        END`,
      })
      .from(schema.reports)
      .where(eq(schema.reports.reporterId, id))
      .orderBy(desc(schema.reports.createdAt))
      .limit(ACTIVITY_LIMIT),
  ]);

  await writeAudit({
    actorId: actor.userId,
    action: "identity.view_user",
    targetType: "user",
    targetId: id,
    reason: "Viewed an account's email, posts, comments and reports",
    ipHash: c.get("ipHash"),
  });

  c.header("Cache-Control", "private, no-store");
  return c.json({
    user: { ...user, email: emails.get(id) ?? null },
    posts,
    comments,
    reports,
  });
});

const STATUS_DECISIONS: Record<string, string> = {
  banned: "ban",
  shadowbanned: "shadowban",
  limited: "limit",
  active: "reinstate",
};

adminRoute.patch(
  "/users/:id",
  requireAdmin("staff"),
  zValidator("json", adminUserUpdateSchema),
  async (c) => {
    const actor = c.get("actor")!;
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const db = getDb();

    if (id === actor.userId && (input.role !== undefined || input.status !== undefined)) {
      return c.json({ error: "You can't change your own role or status." }, 403);
    }

    const outcome = await db.transaction(async (tx) => {
      const [before] = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, id))
        .for("update");
      if (!before) return { error: "User not found", status: 404 as const };

      // Only a super_admin may touch staff-level accounts or hand out staff-level roles.
      const touchesStaff =
        hasAdminRole(before.role, "staff") || (input.role && hasAdminRole(input.role, "staff"));
      if (touchesStaff && actor.role !== "super_admin" && (input.role || input.status)) {
        return { error: "Only a super admin can change staff accounts.", status: 403 as const };
      }

      const role = input.role ?? before.role;
      const status = input.status ?? before.status;
      const statusChanged = status !== before.status;
      const now = new Date();
      const sanction =
        status === "banned" || status === "shadowbanned"
          ? {
              bannedUntil:
                status === "banned" && input.banDays
                  ? new Date(now.getTime() + input.banDays * 86_400_000)
                  : statusChanged || input.banDays !== undefined
                    ? null
                    : before.bannedUntil,
              banReason:
                statusChanged || input.banDays !== undefined ? input.reason : before.banReason,
            }
          : { bannedUntil: null, banReason: null };

      const [after] = await tx
        .update(schema.users)
        .set({
          role,
          status,
          trustLevel: input.trustLevel ?? before.trustLevel,
          ...sanction,
          updatedAt: now,
        })
        .where(eq(schema.users.id, id))
        .returning();

      const snapshot = (u: typeof before) => ({
        role: u.role,
        status: u.status,
        trustLevel: u.trustLevel,
        bannedUntil: u.bannedUntil?.toISOString() ?? null,
      });
      const [primary] = await tx
        .select({ campusId: schema.memberships.campusId })
        .from(schema.memberships)
        .where(eq(schema.memberships.userId, id))
        .orderBy(desc(schema.memberships.isPrimary))
        .limit(1);

      await recordModerationEvent(tx, {
        campusId: primary?.campusId ?? null,
        targetType: "user",
        targetId: id,
        source: "human",
        decision: statusChanged
          ? (STATUS_DECISIONS[status] ?? status)
          : role !== before.role
            ? "role_change"
            : "account_update",
        actorId: actor.userId,
        reason: input.reason,
        details: { before: snapshot(before), after: snapshot(after!) },
      });
      await writeAuditRow(tx, {
        actorId: actor.userId,
        action: "user.update",
        targetType: "user",
        targetId: id,
        before: snapshot(before),
        after: snapshot(after!),
        reason: input.reason,
        ipHash: c.get("ipHash"),
      });
      return { ok: true as const };
    });

    if ("error" in outcome) return c.json({ error: outcome.error }, outcome.status);
    return c.json({ ok: true });
  },
);

adminRoute.get("/drops", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.drops)
    .where(scope ? eq(schema.drops.campusId, scope) : undefined)
    .orderBy(desc(schema.drops.opensAt))
    .limit(50);
  return c.json({ drops: rows });
});

adminRoute.post("/drops", zValidator("json", adminDropCreateSchema), async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const input = c.req.valid("json");
  if (scope && input.campusId !== scope) {
    return c.json({ error: "Campus mods can only schedule drops for their own campus." }, 403);
  }
  const db = getDb();

  const id = uuidv7();
  const [created] = await db
    .insert(schema.drops)
    .values({
      id,
      campusId: input.campusId,
      question: input.question,
      opensAt: new Date(input.opensAt),
      closesAt: new Date(input.closesAt),
    })
    .returning();

  await writeAudit({
    actorId: actor.userId,
    action: "drop.create",
    targetType: "drop",
    targetId: id,
    after: created,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ drop: created }, 201);
});

adminRoute.get("/imports/fuzzy", async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor) && actor.role !== "data_editor") {
    return c.json({ error: "Staff or data_editor only" }, 403);
  }
  const db = getDb();
  const [queue, runs] = await Promise.all([
    db
      .select({
        id: schema.campusFuzzyQueue.id,
        stagingId: schema.campusFuzzyQueue.stagingId,
        rawName: schema.stagingCampuses.rawName,
        countryCode: schema.stagingCampuses.countryCode,
        city: schema.stagingCampuses.city,
        domains: schema.stagingCampuses.domains,
        candidateCampusId: schema.campusFuzzyQueue.candidateCampusId,
        similarity: schema.campusFuzzyQueue.similarity,
        status: schema.campusFuzzyQueue.status,
      })
      .from(schema.campusFuzzyQueue)
      .innerJoin(
        schema.stagingCampuses,
        eq(schema.stagingCampuses.id, schema.campusFuzzyQueue.stagingId),
      )
      .orderBy(desc(schema.campusFuzzyQueue.createdAt))
      .limit(100),
    db
      .select()
      .from(schema.campusImportRuns)
      .orderBy(desc(schema.campusImportRuns.createdAt))
      .limit(20),
  ]);

  return c.json({ queue, runs });
});

adminRoute.post("/imports/dry-run", zValidator("json", adminImportRunSchema), async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor) && actor.role !== "data_editor") {
    return c.json({ error: "Staff or data_editor only" }, 403);
  }
  const input = c.req.valid("json");
  const result = await runIngestion({
    source: input.source,
    dryRun: true,
    limit: input.limit,
    actorId: actor.userId,
  });
  await writeAudit({
    actorId: actor.userId,
    action: "import.dry_run",
    targetType: "import",
    targetId: input.source,
    after: result,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });
  return c.json({ ok: true, result });
});

adminRoute.post("/imports/apply", zValidator("json", adminImportRunSchema), async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor) && actor.role !== "data_editor") {
    return c.json({ error: "Staff or data_editor only" }, 403);
  }
  const input = c.req.valid("json");
  const result = await runIngestion({
    source: input.source,
    dryRun: false,
    limit: input.limit,
    actorId: actor.userId,
  });
  await writeAudit({
    actorId: actor.userId,
    action: "import.apply",
    targetType: "import",
    targetId: input.source,
    after: result,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });
  return c.json({ ok: true, result });
});

adminRoute.post(
  "/imports/fuzzy/:id/decide",
  zValidator(
    "json",
    z.object({
      decision: z.enum(["created_new", "merged", "rejected"]),
      reason: z.string().trim().min(3),
    }),
  ),
  async (c) => {
    const actor = c.get("actor")!;
    if (!isStaffOnly(actor) && actor.role !== "data_editor") {
      return c.json({ error: "Staff or data_editor only" }, 403);
    }
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const db = getDb();

    await db
      .update(schema.campusFuzzyQueue)
      .set({ status: input.decision, reviewedBy: actor.userId })
      .where(eq(schema.campusFuzzyQueue.id, id));

    await writeAudit({
      actorId: actor.userId,
      action: `import.fuzzy.${input.decision}`,
      targetType: "campus_fuzzy_queue",
      targetId: id,
      after: input,
      reason: input.reason,
      ipHash: c.get("ipHash"),
    });

    return c.json({ ok: true });
  },
);

/** Two-admin approval gate before super_admin can resolve an author for a legal request */
adminRoute.get("/legal-reveal", async (c) => {
  const actor = c.get("actor")!;
  if (actor.role !== "super_admin") return c.json({ error: "super_admin only" }, 403);
  const db = getDb();
  const requests = await db
    .select()
    .from(schema.legalRevealRequests)
    .orderBy(desc(schema.legalRevealRequests.createdAt))
    .limit(50);
  return c.json({ requests });
});

adminRoute.post("/legal-reveal", zValidator("json", adminLegalRevealRequestSchema), async (c) => {
  const actor = c.get("actor")!;
  if (actor.role !== "super_admin") return c.json({ error: "super_admin only" }, 403);
  const input = c.req.valid("json");
  const db = getDb();
  const id = uuidv7();
  const [created] = await db
    .insert(schema.legalRevealRequests)
    .values({
      id,
      targetType: input.targetType,
      targetId: input.targetId,
      requestedBy: actor.userId,
      legalReference: input.legalReference,
      reason: input.reason,
      status: "pending_second_admin",
    })
    .returning();

  await writeAudit({
    actorId: actor.userId,
    action: "legal_reveal.request",
    targetType: input.targetType,
    targetId: input.targetId,
    after: created,
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ request: created }, 201);
});

adminRoute.post(
  "/legal-reveal/:id/approve",
  zValidator("json", adminLegalRevealApproveSchema),
  async (c) => {
    const actor = c.get("actor")!;
    if (actor.role !== "super_admin") return c.json({ error: "super_admin only" }, 403);
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const db = getDb();

    const [reqRow] = await db
      .select()
      .from(schema.legalRevealRequests)
      .where(eq(schema.legalRevealRequests.id, id))
      .limit(1);
    if (!reqRow) return c.json({ error: "Legal reveal request not found" }, 404);
    if (reqRow.requestedBy === actor.userId) {
      return c.json({ error: "A second distinct super_admin must approve this request." }, 403);
    }

    await db
      .update(schema.legalRevealRequests)
      .set({
        status: input.decision,
        approvedBy: actor.userId,
        decidedAt: new Date(),
      })
      .where(eq(schema.legalRevealRequests.id, id));

    let revealedAuthor: { userId: string; emailHmac: string; handle: string | null } | null = null;
    if (input.decision === "approved") {
      let authorId: string | null = null;
      if (reqRow.targetType === "post") {
        const [p] = await db
          .select({ authorId: schema.posts.authorId })
          .from(schema.posts)
          .where(eq(schema.posts.id, reqRow.targetId))
          .limit(1);
        authorId = p?.authorId ?? null;
      } else {
        const [cm] = await db
          .select({ authorId: schema.comments.authorId })
          .from(schema.comments)
          .where(eq(schema.comments.id, reqRow.targetId))
          .limit(1);
        authorId = cm?.authorId ?? null;
      }

      if (authorId) {
        const [u] = await db
          .select({
            userId: schema.users.id,
            emailHmac: schema.users.emailHmac,
            handle: schema.users.handle,
          })
          .from(schema.users)
          .where(eq(schema.users.id, authorId))
          .limit(1);
        revealedAuthor = u ?? null;
      }
    }

    await writeAudit({
      actorId: actor.userId,
      action: `legal_reveal.${input.decision}`,
      targetType: reqRow.targetType,
      targetId: reqRow.targetId,
      before: reqRow,
      after: { decision: input.decision, revealedUserId: revealedAuthor?.userId ?? null },
      reason: input.reason,
      ipHash: c.get("ipHash"),
    });

    return c.json({ ok: true, revealedAuthor });
  },
);

adminRoute.get("/growth", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();

  const [summary] = await db
    .select({
      totalCampuses: sql<number>`count(*)::int`,
      liveCampuses: sql<number>`count(*) filter (where ${schema.campuses.status} = 'live')::int`,
      seededCampuses: sql<number>`count(*) filter (where ${schema.campuses.status} = 'seeded')::int`,
      totalMembers: sql<number>`coalesce(sum(${schema.campuses.memberCount}), 0)::int`,
    })
    .from(schema.campuses)
    .where(scope ? eq(schema.campuses.id, scope) : undefined);

  const nearUnlock = await db
    .select()
    .from(schema.campuses)
    .where(scope ? eq(schema.campuses.id, scope) : eq(schema.campuses.status, "seeded"))
    .orderBy(desc(schema.campuses.memberCount))
    .limit(20);

  return c.json({
    summary,
    nearUnlock: nearUnlock.map(toCampusSummary),
  });
});

adminRoute.get("/audit", requireAdmin("staff"), async (c) => {
  const db = getDb();
  const logs = await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(100);
  return c.json({ logs });
});
