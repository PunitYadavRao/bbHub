import { getDb, schema } from "@bbhub/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Fixture, containsAnyId, hasTestDatabase, type TestUser } from "./test/harness.js";
import { app } from "./app.js";
import { rememberSignInEmail } from "./lib/user-emails.js";

describe.skipIf(!hasTestDatabase)("admin users (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let superAdmin: TestUser;
  let staff: TestUser;
  let mod: TestUser;

  beforeAll(async () => {
    campus = await fx.campus();
    superAdmin = await fx.user({ role: "super_admin" });
    staff = await fx.user({ role: "staff" });
    mod = await fx.user({ campusId: campus.id, role: "campus_mod" });
  });

  afterAll(() => fx.cleanup());

  function patch(as: TestUser, id: string, body: Record<string, unknown>) {
    return app.request(`/admin/users/${id}`, {
      method: "PATCH",
      headers: as.headers,
      body: JSON.stringify(body),
    });
  }

  async function userEvents(id: string) {
    return getDb()
      .select()
      .from(schema.moderationEvents)
      .where(
        and(
          eq(schema.moderationEvents.targetType, "user"),
          eq(schema.moderationEvents.targetId, id),
        ),
      );
  }

  it("keeps the users list and edits to staff", async () => {
    expect((await app.request("/admin/users", { headers: mod.headers })).status).toBe(403);
    const someone = await fx.user({ campusId: campus.id });
    expect((await patch(mod, someone.id, { status: "banned", reason: "nope" })).status).toBe(403);
  });

  it("bans for a set time, logs it, and lists the account as sanctioned", async () => {
    const target = await fx.user({ campusId: campus.id });
    const res = await patch(staff, target.id, {
      status: "banned",
      banDays: 30,
      reason: "Repeated doxxing",
    });
    expect(res.status).toBe(200);
    const [row] = await getDb().select().from(schema.users).where(eq(schema.users.id, target.id));
    expect(row!.status).toBe("banned");
    expect(row!.banReason).toBe("Repeated doxxing");
    expect((row!.bannedUntil!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(30, 0);

    const events = await userEvents(target.id);
    expect(events.map((e) => e.decision)).toEqual(["ban"]);
    expect(events[0]).toMatchObject({ source: "human", actorId: staff.id, campusId: campus.id });

    const list = (await (
      await app.request("/admin/users?view=sanctioned", { headers: staff.headers })
    ).json()) as { users: Array<{ id: string; bannedUntil: string | null }> };
    expect(list.users.find((u) => u.id === target.id)?.bannedUntil).toBeTruthy();
  });

  it("lifts a sanction and clears the ban fields", async () => {
    const target = await fx.user({ campusId: campus.id, status: "shadowbanned" });
    expect(
      (await patch(staff, target.id, { status: "active", reason: "Appeal accepted" })).status,
    ).toBe(200);
    const [row] = await getDb().select().from(schema.users).where(eq(schema.users.id, target.id));
    expect(row).toMatchObject({ status: "active", bannedUntil: null, banReason: null });
    expect((await userEvents(target.id)).map((e) => e.decision)).toEqual(["reinstate"]);
  });

  it("stops staff from promoting to staff or changing themselves", async () => {
    const target = await fx.user({ campusId: campus.id });
    expect((await patch(staff, target.id, { role: "staff", reason: "promote" })).status).toBe(403);
    expect((await patch(staff, staff.id, { status: "active", reason: "self" })).status).toBe(403);
    expect(
      (await patch(staff, superAdmin.id, { status: "banned", banDays: 1, reason: "x x" })).status,
    ).toBe(403);
    expect(
      (await patch(superAdmin, target.id, { role: "campus_mod", reason: "New mod" })).status,
    ).toBe(200);
    expect((await userEvents(target.id)).map((e) => e.decision)).toEqual(["role_change"]);
  });

  it("shows sign-in emails and activity to super admins only, and logs each view", async () => {
    const db = getDb();
    const author = await fx.user({ campusId: campus.id });
    const reporter = await fx.user({ campusId: campus.id });
    await rememberSignInEmail(db, author.id, "Author.Person@Rishihood.edu.in");
    await rememberSignInEmail(db, reporter.id, "reporter@rishihood.edu.in");

    const [stored] = await db
      .select()
      .from(schema.userEmails)
      .where(eq(schema.userEmails.userId, author.id));
    expect(stored!.emailCiphertext).not.toContain("rishihood");

    const post = await fx.post(campus.id, author.id, "who wrote this");
    await fx.comment(post, campus.id, author.id, "and this reply");
    const report = await app.request("/reports", {
      method: "POST",
      headers: reporter.headers,
      body: JSON.stringify({ targetType: "post", targetId: post, reason: "harassment" }),
    });
    expect(report.status).toBe(200);

    for (const who of [staff, mod]) {
      expect((await app.request("/admin/users/registered", { headers: who.headers })).status).toBe(
        403,
      );
      expect(
        (await app.request(`/admin/users/${author.id}/activity`, { headers: who.headers })).status,
      ).toBe(403);
    }

    // Staff still moderate anonymously: no identity block, no ids.
    const staffItem = await (
      await app.request(`/admin/moderation/items/post/${post}`, { headers: staff.headers })
    ).json();
    expect(staffItem).not.toHaveProperty("identity");
    expect(containsAnyId(staffItem, [author.id, reporter.id])).toEqual([]);

    const list = (await (
      await app.request("/admin/users/registered?q=reporter@rishihood.edu.in", {
        headers: superAdmin.headers,
      })
    ).json()) as { users: Array<{ id: string; email: string | null; reportsFiled: number }> };
    expect(list.users).toEqual([
      expect.objectContaining({
        id: reporter.id,
        email: "reporter@rishihood.edu.in",
        reportsFiled: 1,
      }),
    ]);

    const activity = (await (
      await app.request(`/admin/users/${author.id}/activity`, { headers: superAdmin.headers })
    ).json()) as {
      user: { email: string | null };
      posts: Array<{ id: string }>;
      comments: Array<{ postId: string }>;
    };
    expect(activity.user.email).toBe("author.person@rishihood.edu.in");
    expect(activity.posts.map((p) => p.id)).toEqual([post]);
    expect(activity.comments.map((cm) => cm.postId)).toEqual([post]);

    const reporterActivity = (await (
      await app.request(`/admin/users/${reporter.id}/activity`, { headers: superAdmin.headers })
    ).json()) as { reports: Array<{ targetId: string; reason: string; excerpt: string | null }> };
    expect(reporterActivity.reports).toEqual([
      expect.objectContaining({ targetId: post, reason: "harassment", excerpt: "who wrote this" }),
    ]);

    const item = (await (
      await app.request(`/admin/moderation/items/post/${post}`, { headers: superAdmin.headers })
    ).json()) as {
      identity: { authorEmail: string; reporters: Array<{ email: string; reason: string }> };
    };
    expect(item.identity.authorEmail).toBe("author.person@rishihood.edu.in");
    expect(item.identity.reporters).toEqual([
      expect.objectContaining({ email: "reporter@rishihood.edu.in", reason: "harassment" }),
    ]);

    const audits = await db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.actorId, superAdmin.id));
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining(["identity.list_emails", "identity.view_user", "identity.view_item"]),
    );
  });

  it("rejects a ban length unless banning", async () => {
    const target = await fx.user({ campusId: campus.id });
    expect(
      (await patch(staff, target.id, { status: "limited", banDays: 3, reason: "x x" })).status,
    ).toBe(400);
  });
});
