import { getDb, schema } from "@bbhub/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { containsAnyId, Fixture, hasTestDatabase, type TestUser } from "./test/harness.js";
import { app } from "./app.js";

type QueueResponse = {
  total: number;
  counts: { reported: number; hidden: number; priority: number };
  items: Array<{
    targetType: string;
    targetId: string;
    priority: boolean;
    reportCount: number;
    reasons: Record<string, number>;
    lastAction: string | null;
  }>;
};

describe.skipIf(!hasTestDatabase)("admin moderation queue and actions (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let otherCampus: { id: string; slug: string };
  let admin: TestUser;
  let mod: TestUser;
  let author: TestUser;
  let student: TestUser;
  const reporters: TestUser[] = [];

  beforeAll(async () => {
    campus = await fx.campus();
    otherCampus = await fx.campus();
    admin = await fx.user({ role: "staff", handle: `itadm${Date.now() % 1e6}` });
    mod = await fx.user({ campusId: campus.id, role: "campus_mod" });
    author = await fx.user({ campusId: campus.id });
    student = await fx.user({ campusId: campus.id });
    for (let i = 0; i < 3; i++) reporters.push(await fx.user({ campusId: campus.id }));
  });

  afterAll(() => fx.cleanup());

  async function reportN(targetId: string, n: number, reason = "spam", type = "post") {
    for (const r of reporters.slice(0, n)) {
      await app.request("/reports", {
        method: "POST",
        headers: r.headers,
        body: JSON.stringify({ targetType: type, targetId, reason }),
      });
    }
  }

  async function queue(user: TestUser, tab = "reported") {
    const res = await app.request(`/admin/moderation/queue?tab=${tab}`, { headers: user.headers });
    expect(res.status).toBe(200);
    return (await res.json()) as QueueResponse;
  }

  function act(user: TestUser, body: Record<string, unknown>) {
    return app.request("/admin/moderation/actions", {
      method: "POST",
      headers: user.headers,
      body: JSON.stringify(body),
    });
  }

  async function humanEvents(targetId: string) {
    return getDb()
      .select()
      .from(schema.moderationEvents)
      .where(
        and(
          eq(schema.moderationEvents.targetId, targetId),
          eq(schema.moderationEvents.source, "human"),
        ),
      );
  }

  it("blocks students and signed-out visitors", async () => {
    expect((await app.request("/admin/moderation/queue")).status).toBe(401);
    expect(
      (await app.request("/admin/moderation/queue", { headers: student.headers })).status,
    ).toBe(403);
    expect((await act(student, { items: [], action: "approve", reason: "x" })).status).toBe(403);
  });

  it("lists queued items with doxxing first and never includes user ids", async () => {
    const spam = await fx.post(campus.id, author.id, "spammy post");
    const doxx = await fx.post(campus.id, author.id, "doxxing post");
    await reportN(spam, 3, "spam");
    await reportN(doxx, 1, "doxxing");

    const body = await queue(admin);
    const ids = body.items.map((i) => i.targetId);
    expect(ids).toContain(spam);
    expect(ids.indexOf(doxx)).toBeLessThan(ids.indexOf(spam));
    expect(body.items.find((i) => i.targetId === doxx)).toMatchObject({
      priority: true,
      reasons: { doxxing: 1 },
    });
    expect(body.counts.priority).toBeGreaterThanOrEqual(1);
    expect(
      containsAnyId(body, [author.id, admin.id, mod.id, ...reporters.map((r) => r.id)]),
    ).toEqual([]);
  });

  it("shows an item's detail without the author's or reporters' ids", async () => {
    const post = await fx.post(campus.id, author.id, "detail post");
    await fx.comment(post, campus.id, student.id, "a reply");
    await reportN(post, 3, "harassment");
    const res = await app.request(`/admin/moderation/items/post/${post}`, {
      headers: admin.headers,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      author: { ref: string };
      reports: unknown[];
      thread: { comments: unknown[] };
      history: Array<{ decision: string }>;
    };
    expect(body.author.ref).toMatch(/^Author #[0-9A-F]{6}$/);
    expect(body.reports).toHaveLength(3);
    expect(body.thread.comments).toHaveLength(1);
    expect(body.history.map((h) => h.decision)).toContain("queued");
    expect(containsAnyId(body, [author.id, student.id, ...reporters.map((r) => r.id)])).toEqual([]);
  });

  it("filters a campus mod's queue to their campus and supports search", async () => {
    const away = await fx.post(otherCampus.id, author.id, "faraway needle");
    const home = await fx.post(campus.id, author.id, "homegrown needle");
    await reportN(away, 1, "doxxing");
    await reportN(home, 1, "doxxing");
    const modIds = (await queue(mod)).items.map((i) => i.targetId);
    expect(modIds).toContain(home);
    expect(modIds).not.toContain(away);

    const res = await app.request("/admin/moderation/queue?tab=reported&q=needle", {
      headers: admin.headers,
    });
    const found = ((await res.json()) as QueueResponse).items.map((i) => i.targetId);
    expect(found.sort()).toEqual([away, home].sort());
  });

  it("keeps campus mods to their own campus", async () => {
    const away = await fx.post(otherCampus.id, author.id, "other campus post");
    expect(
      (await app.request(`/admin/moderation/items/post/${away}`, { headers: mod.headers })).status,
    ).toBe(403);
    const res = await act(mod, {
      items: [{ targetType: "post", targetId: away }],
      action: "hide",
      reason: "testing scope",
    });
    expect(res.status).toBe(422);
    expect((await humanEvents(away)).length).toBe(0);
  });

  it.each(["approve", "hide", "remove"] as const)(
    "%s writes a moderation event and an audit row",
    async (action) => {
      const post = await fx.post(campus.id, author.id, `${action} me`);
      await reportN(post, 3);
      const res = await act(mod, {
        items: [{ targetType: "post", targetId: post }],
        action,
        reason: "Reviewed in test",
      });
      expect(res.status).toBe(200);

      const [row] = await getDb()
        .select({
          status: schema.posts.status,
          moderationStatus: schema.posts.moderationStatus,
          reportCount: schema.posts.reportCount,
        })
        .from(schema.posts)
        .where(eq(schema.posts.id, post));
      expect(row).toEqual({
        status: action === "approve" ? "visible" : action === "hide" ? "held" : "removed",
        moderationStatus:
          action === "approve" ? "approved" : action === "hide" ? "hidden" : "removed",
        reportCount: 0,
      });

      const events = await humanEvents(post);
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ decision: action, actorId: mod.id });
      const audit = await getDb()
        .select()
        .from(schema.auditLog)
        .where(and(eq(schema.auditLog.targetId, post), eq(schema.auditLog.actorId, mod.id)));
      expect(audit).toHaveLength(1);

      const open = await getDb()
        .select()
        .from(schema.reports)
        .where(and(eq(schema.reports.targetId, post), eq(schema.reports.status, "open")));
      expect(open).toHaveLength(0);
    },
  );

  it("bans the author for the chosen days and logs it without the author's id", async () => {
    const offender = await fx.user({ campusId: campus.id });
    const post = await fx.post(campus.id, offender.id, "ban me");
    const res = await act(admin, {
      items: [{ targetType: "post", targetId: post }],
      action: "ban",
      banDays: 7,
      reason: "Repeated harassment",
    });
    expect(res.status).toBe(200);
    const [user] = await getDb()
      .select({
        status: schema.users.status,
        bannedUntil: schema.users.bannedUntil,
        banReason: schema.users.banReason,
      })
      .from(schema.users)
      .where(eq(schema.users.id, offender.id));
    expect(user!.status).toBe("banned");
    expect(user!.banReason).toBe("Repeated harassment");
    const days = (user!.bannedUntil!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);

    const events = await humanEvents(post);
    expect(events).toHaveLength(1);
    expect(events[0]!.decision).toBe("ban");
    expect(containsAnyId(events[0], [offender.id])).toEqual([]);
  });

  it("shadowbans in bulk and refuses to sanction admins", async () => {
    const offender = await fx.user({ campusId: campus.id });
    const a = await fx.post(campus.id, offender.id, "bulk a");
    const b = await fx.post(campus.id, offender.id, "bulk b");
    const staffPost = await fx.post(campus.id, mod.id, "post by a moderator");
    const res = await act(admin, {
      items: [
        { targetType: "post", targetId: a },
        { targetType: "post", targetId: b },
        { targetType: "post", targetId: staffPost },
      ],
      action: "shadowban",
      reason: "Spam ring",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { processed: number; failed: Array<{ targetId: string }> };
    expect(body.processed).toBe(2);
    expect(body.failed.map((f) => f.targetId)).toEqual([staffPost]);
    expect((await humanEvents(a)).length).toBe(1);
    expect((await humanEvents(b)).length).toBe(1);
    expect((await humanEvents(staffPost)).length).toBe(0);
  });

  it("requires a ban duration choice and a reason", async () => {
    const post = await fx.post(campus.id, author.id);
    expect(
      (
        await act(admin, {
          items: [{ targetType: "post", targetId: post }],
          action: "ban",
          reason: "no duration",
        })
      ).status,
    ).toBe(400);
    expect(
      (await act(admin, { items: [{ targetType: "post", targetId: post }], action: "hide" }))
        .status,
    ).toBe(400);
  });

  it("summarises the last 14 IST days for the overview", async () => {
    const res = await app.request("/admin/moderation/overview", { headers: admin.headers });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      days: Array<{ date: string; posts: number; reports: number; actions: number }>;
      today: { posts: number; reports: number; actions: number };
      week: { posts: number };
    };
    expect(body.days).toHaveLength(14);
    const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(),
    );
    expect(body.days.at(-1)!.date).toBe(todayIst);
    expect(body.today.posts).toBeGreaterThan(0);
    expect(body.today.reports).toBeGreaterThan(0);
    expect(body.today.actions).toBeGreaterThan(0);
    expect(body.week.posts).toBeGreaterThanOrEqual(body.today.posts);
    expect(
      (await app.request("/admin/moderation/overview", { headers: student.headers })).status,
    ).toBe(403);
  });

  it("lists moderation events with filters, scoped for campus mods", async () => {
    const away = await fx.post(otherCampus.id, author.id, "events elsewhere");
    await act(admin, {
      items: [{ targetType: "post", targetId: away }],
      action: "hide",
      reason: "Event scope test",
    });
    type Events = {
      events: Array<{ targetId: string | null; source: string; actor: string | null }>;
    };
    const all = (await (
      await app.request("/admin/moderation/events?source=human", { headers: admin.headers })
    ).json()) as Events;
    expect(all.events.every((e) => e.source === "human")).toBe(true);
    expect(all.events.map((e) => e.targetId)).toContain(away);

    const scoped = (await (
      await app.request("/admin/moderation/events", { headers: mod.headers })
    ).json()) as Events;
    expect(scoped.events.map((e) => e.targetId)).not.toContain(away);
    expect(
      (await app.request("/admin/moderation/events", { headers: student.headers })).status,
    ).toBe(403);
    expect(containsAnyId(all, [author.id, student.id, ...reporters.map((r) => r.id)])).toEqual([]);
  });

  it("lists acted items under Recently actioned", async () => {
    const post = await fx.post(campus.id, author.id, "actioned post");
    await act(admin, {
      items: [{ targetType: "post", targetId: post }],
      action: "hide",
      reason: "Hide for test",
    });
    const body = await queue(admin, "actioned");
    expect(body.items.find((i) => i.targetId === post)?.lastAction).toBe("hide");
    expect((await queue(admin, "hidden")).items.map((i) => i.targetId)).toContain(post);
  });
});
