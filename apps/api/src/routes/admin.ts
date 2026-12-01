import { createHash } from "node:crypto";
import { computeEmailHmac } from "@bbhub/auth";
import { runIngestion } from "@bbhub/campus-data";
import {
  adminBulkModerationSchema,
  adminCampusMergeSchema,
  adminCampusModuleToggleSchema,
  adminCampusPatchSchema,
  adminDomainDecisionSchema,
  adminDropCreateSchema,
  adminImportRunSchema,
  adminLegalRevealApproveSchema,
  adminLegalRevealRequestSchema,
  adminModerationDecisionSchema,
  adminUserUpdateSchema,
  adminVerificationDecisionSchema,
} from "@bbhub/contracts";
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { getSecrets, toCampusSummary } from "../lib/dto.js";
import { type ActorContext, type ApiEnv, requireAdmin } from "../lib/middleware.js";

export const adminRoute = new Hono<ApiEnv>();

adminRoute.use("*", requireAdmin);

function getModCampusScope(actor: ActorContext): string | null {
  if (actor.role === "super_admin" || actor.role === "staff" || actor.role === "data_editor") {
    return null;
  }
  return actor.memberships[0]?.campusId ?? "__none__";
}

function isStaffOnly(actor: ActorContext): boolean {
  return actor.role === "super_admin" || actor.role === "staff";
}

function opaqueAuthorNumber(authorId: string): string {
  return `Author #${createHash("sha256").update(authorId).digest("hex").slice(0, 6).toUpperCase()}`;
}

async function writeAudit(params: {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
  reason: string;
  ipHash: string;
}) {
  const db = getDb();
  await db.insert(schema.auditLog).values({
    id: uuidv7(),
    actorId: params.actorId,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    before: params.before ?? null,
    after: params.after ?? null,
    reason: params.reason,
    ipHash: params.ipHash,
  });
}

async function applyReportAction(
  reportId: string,
  action: "dismiss" | "hold" | "remove" | "warn_author" | "ban_author" | "shadowban_author",
  actor: ActorContext,
  reason: string,
  ipHash: string,
): Promise<boolean> {
  const db = getDb();
  const [rep] = await db
    .select()
    .from(schema.reports)
    .where(eq(schema.reports.id, reportId))
    .limit(1);
  if (!rep) return false;

  const scope = getModCampusScope(actor);
  if (scope && rep.campusId !== scope) {
    throw new Error("Campus mod cannot act outside assigned campus");
  }

  await db
    .update(schema.reports)
    .set({
      status: action === "dismiss" ? "dismissed" : "upheld",
      handledBy: actor.userId,
      handledAt: new Date(),
    })
    .where(eq(schema.reports.id, reportId));

  if (action === "hold" || action === "remove") {
    const targetStatus = action === "hold" ? "held" : "removed";
    if (rep.targetType === "post") {
      await db
        .update(schema.posts)
        .set({ status: targetStatus })
        .where(eq(schema.posts.id, rep.targetId));
    } else {
      await db
        .update(schema.comments)
        .set({ status: targetStatus })
        .where(eq(schema.comments.id, rep.targetId));
    }
  }

  if (action === "ban_author" || action === "shadowban_author" || action === "warn_author") {
    let authorId: string | null = null;
    if (rep.targetType === "post") {
      const [p] = await db
        .select({ authorId: schema.posts.authorId })
        .from(schema.posts)
        .where(eq(schema.posts.id, rep.targetId))
        .limit(1);
      authorId = p?.authorId ?? null;
    } else {
      const [cm] = await db
        .select({ authorId: schema.comments.authorId })
        .from(schema.comments)
        .where(eq(schema.comments.id, rep.targetId))
        .limit(1);
      authorId = cm?.authorId ?? null;
    }

    if (authorId) {
      const nextStatus =
        action === "ban_author"
          ? "banned"
          : action === "shadowban_author"
            ? "shadowbanned"
            : "limited";
      await db
        .update(schema.users)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(schema.users.id, authorId));
    }
  }

  await writeAudit({
    actorId: actor.userId,
    action: `moderation.${action}`,
    targetType: rep.targetType,
    targetId: rep.targetId,
    before: { status: rep.status, reason: rep.reason },
    after: { action },
    reason,
    ipHash,
  });

  return true;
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

adminRoute.get("/reports", async (c) => {
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();
  const rows = await db
    .select({
      id: schema.reports.id,
      campusId: schema.reports.campusId,
      campusName: schema.campuses.name,
      targetType: schema.reports.targetType,
      targetId: schema.reports.targetId,
      reason: schema.reports.reason,
      detail: schema.reports.detail,
      weight: schema.reports.weight,
      status: schema.reports.status,
      createdAt: schema.reports.createdAt,
    })
    .from(schema.reports)
    .innerJoin(schema.campuses, eq(schema.campuses.id, schema.reports.campusId))
    .where(scope ? eq(schema.reports.campusId, scope) : undefined)
    .orderBy(desc(schema.reports.weight), desc(schema.reports.createdAt))
    .limit(100);

  return c.json({ reports: rows });
});

/** Returns the reported author's other content keyed by opaque internal number ONLY (never userId/handle) */
adminRoute.get("/reports/:id/author-history", async (c) => {
  const id = c.req.param("id");
  const actor = c.get("actor")!;
  const scope = getModCampusScope(actor);
  const db = getDb();

  const [rep] = await db.select().from(schema.reports).where(eq(schema.reports.id, id)).limit(1);
  if (!rep) return c.json({ error: "Report not found" }, 404);
  if (scope && rep.campusId !== scope) return c.json({ error: "Forbidden" }, 403);

  let authorId: string | null = null;
  if (rep.targetType === "post") {
    const [p] = await db
      .select({ authorId: schema.posts.authorId })
      .from(schema.posts)
      .where(eq(schema.posts.id, rep.targetId))
      .limit(1);
    authorId = p?.authorId ?? null;
  } else {
    const [cm] = await db
      .select({ authorId: schema.comments.authorId })
      .from(schema.comments)
      .where(eq(schema.comments.id, rep.targetId))
      .limit(1);
    authorId = cm?.authorId ?? null;
  }

  if (!authorId) return c.json({ authorRef: null, posts: [], comments: [] });

  const [otherPosts, otherComments] = await Promise.all([
    db
      .select({
        id: schema.posts.id,
        title: schema.posts.title,
        body: schema.posts.body,
        status: schema.posts.status,
        createdAt: schema.posts.createdAt,
      })
      .from(schema.posts)
      .where(and(eq(schema.posts.authorId, authorId), eq(schema.posts.campusId, rep.campusId)))
      .orderBy(desc(schema.posts.createdAt))
      .limit(20),
    db
      .select({
        id: schema.comments.id,
        body: schema.comments.body,
        status: schema.comments.status,
        createdAt: schema.comments.createdAt,
      })
      .from(schema.comments)
      .where(
        and(eq(schema.comments.authorId, authorId), eq(schema.comments.campusId, rep.campusId)),
      )
      .orderBy(desc(schema.comments.createdAt))
      .limit(20),
  ]);

  return c.json({
    authorRef: opaqueAuthorNumber(authorId),
    posts: otherPosts,
    comments: otherComments,
  });
});

adminRoute.post(
  "/reports/:id/decide",
  zValidator("json", adminModerationDecisionSchema),
  async (c) => {
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const actor = c.get("actor")!;
    const ok = await applyReportAction(id, input.action, actor, input.reason, c.get("ipHash"));
    if (!ok) return c.json({ error: "Report not found" }, 404);
    return c.json({ ok: true });
  },
);

adminRoute.post("/reports/bulk", zValidator("json", adminBulkModerationSchema), async (c) => {
  const input = c.req.valid("json");
  const actor = c.get("actor")!;
  let processed = 0;
  for (const reportId of input.reportIds) {
    const ok = await applyReportAction(
      reportId,
      input.action,
      actor,
      input.reason,
      c.get("ipHash"),
    );
    if (ok) processed += 1;
  }
  return c.json({ ok: true, processed });
});

adminRoute.get("/users/lookup", async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor)) return c.json({ error: "Staff only" }, 403);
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

adminRoute.patch("/users/:id", zValidator("json", adminUserUpdateSchema), async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor)) return c.json({ error: "Staff only" }, 403);
  const id = c.req.param("id");
  const input = c.req.valid("json");
  const db = getDb();

  const [before] = await db.select().from(schema.users).where(eq(schema.users.id, id)).limit(1);
  if (!before) return c.json({ error: "User not found" }, 404);

  const [after] = await db
    .update(schema.users)
    .set({
      role: input.role ?? before.role,
      status: input.status ?? before.status,
      trustLevel: input.trustLevel ?? before.trustLevel,
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, id))
    .returning();

  await writeAudit({
    actorId: actor.userId,
    action: "user.update",
    targetType: "user",
    targetId: id,
    before: { role: before.role, status: before.status, trustLevel: before.trustLevel },
    after: { role: after!.role, status: after!.status, trustLevel: after!.trustLevel },
    reason: input.reason,
    ipHash: c.get("ipHash"),
  });

  return c.json({ ok: true });
});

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

adminRoute.get("/audit", async (c) => {
  const actor = c.get("actor")!;
  if (!isStaffOnly(actor)) return c.json({ error: "Staff only" }, 403);
  const db = getDb();
  const logs = await db.select().from(schema.auditLog).orderBy(desc(schema.auditLog.at)).limit(100);
  return c.json({ logs });
});

void inArray;
