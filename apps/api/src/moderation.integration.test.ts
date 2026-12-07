import { getDb, schema } from "@bbhub/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { containsAnyId, Fixture, hasTestDatabase, type TestUser } from "./test/harness.js";
import { app } from "./app.js";

type FeedResponse = { posts: Array<{ id: string }> };
type PostResponse = { post: { id: string }; comments: Array<{ id: string }> };

describe.skipIf(!hasTestDatabase)("shadowban visibility (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let banned: TestUser;
  let viewer: TestUser;
  let bannedPost: string;
  let viewerPost: string;
  let bannedReply: string;

  beforeAll(async () => {
    campus = await fx.campus();
    banned = await fx.user({ campusId: campus.id, status: "shadowbanned" });
    viewer = await fx.user({ campusId: campus.id });
    bannedPost = await fx.post(campus.id, banned.id, "post by a shadowbanned author");
    viewerPost = await fx.post(campus.id, viewer.id, "post by a normal student");
    bannedReply = await fx.comment(viewerPost, campus.id, banned.id, "reply by shadowbanned");
  });

  afterAll(() => fx.cleanup());

  async function feedIds(headers?: Record<string, string>) {
    const res = await app.request(`/feed?scope=campus&campusSlug=${campus.slug}&sort=latest`, {
      headers,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as FeedResponse).posts.map((p) => p.id);
  }

  it("shows the shadowbanned author their own post in the feed", async () => {
    expect(await feedIds(banned.headers)).toContain(bannedPost);
  });

  it("hides it from other students and from signed-out visitors", async () => {
    const asViewer = await feedIds(viewer.headers);
    expect(asViewer).toContain(viewerPost);
    expect(asViewer).not.toContain(bannedPost);
    expect(await feedIds()).not.toContain(bannedPost);
  });

  it("404s the post page for everyone but the author", async () => {
    expect((await app.request(`/posts/${bannedPost}`, { headers: banned.headers })).status).toBe(
      200,
    );
    expect((await app.request(`/posts/${bannedPost}`, { headers: viewer.headers })).status).toBe(
      404,
    );
    expect((await app.request(`/posts/${bannedPost}`)).status).toBe(404);
  });

  it("hides the shadowbanned person's replies from others only", async () => {
    const replies = async (headers?: Record<string, string>) => {
      const res = await app.request(`/posts/${viewerPost}`, { headers });
      return ((await res.json()) as PostResponse).comments.map((cm) => cm.id);
    };
    expect(await replies(banned.headers)).toContain(bannedReply);
    expect(await replies(viewer.headers)).not.toContain(bannedReply);
    expect(await replies()).not.toContain(bannedReply);
  });
});

async function postState(id: string) {
  const [row] = await getDb()
    .select({
      status: schema.posts.status,
      moderationStatus: schema.posts.moderationStatus,
      reportCount: schema.posts.reportCount,
    })
    .from(schema.posts)
    .where(eq(schema.posts.id, id));
  return row!;
}

async function events(targetId: string) {
  return getDb()
    .select()
    .from(schema.moderationEvents)
    .where(eq(schema.moderationEvents.targetId, targetId));
}

describe.skipIf(!hasTestDatabase)("reporting (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let author: TestUser;
  const reporters: TestUser[] = [];

  beforeAll(async () => {
    campus = await fx.campus();
    author = await fx.user({ campusId: campus.id });
    for (let i = 0; i < 4; i++) reporters.push(await fx.user({ campusId: campus.id }));
  });

  afterAll(() => fx.cleanup());

  function report(
    user: TestUser,
    targetId: string,
    reason = "spam",
    targetType: "post" | "comment" = "post",
  ) {
    return app.request("/reports", {
      method: "POST",
      headers: user.headers,
      body: JSON.stringify({ targetType, targetId, reason }),
    });
  }

  it("blocks a second report of the same item by the same person", async () => {
    const post = await fx.post(campus.id, author.id);
    expect((await report(reporters[0]!, post)).status).toBe(201);
    const again = await report(reporters[0]!, post);
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ok: true, alreadyReported: true });
    expect((await postState(post)).reportCount).toBe(1);
  });

  it("keeps exactly one report when the same person double-submits at once", async () => {
    const post = await fx.post(campus.id, author.id);
    const results = await Promise.all([
      report(reporters[1]!, post),
      report(reporters[1]!, post),
      report(reporters[1]!, post),
    ]);
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    const rows = await getDb()
      .select({ id: schema.reports.id })
      .from(schema.reports)
      .where(
        and(eq(schema.reports.targetId, post), eq(schema.reports.reporterId, reporters[1]!.id)),
      );
    expect(rows).toHaveLength(1);
    expect((await postState(post)).reportCount).toBe(1);
  });

  it("queues an item on the 3rd report from different people, while it stays visible", async () => {
    const post = await fx.post(campus.id, author.id);
    await report(reporters[0]!, post);
    await report(reporters[1]!, post);
    expect(await postState(post)).toMatchObject({ moderationStatus: "approved", reportCount: 2 });

    const third = await report(reporters[2]!, post, "harassment");
    expect(third.status).toBe(201);
    expect(await postState(post)).toMatchObject({
      status: "visible",
      moderationStatus: "reported",
      reportCount: 3,
    });
    const queued = (await events(post)).filter((e) => e.decision === "queued");
    expect(queued).toHaveLength(1);
    expect(queued[0]!.source).toBe("system");
  });

  it("queues a doxxing report straight away", async () => {
    const post = await fx.post(campus.id, author.id);
    await report(reporters[3]!, post, "doxxing");
    expect(await postState(post)).toMatchObject({ moderationStatus: "reported", reportCount: 1 });
  });

  it("still auto-hides once open reports reach the safety-net weight", async () => {
    const post = await fx.post(campus.id, author.id);
    // Trust level 2 reporters weigh 1.6 each: 3 reports = 4.8 (queued), 4 = 6.4 (hidden).
    for (const r of reporters.slice(0, 3)) await report(r, post);
    expect((await postState(post)).status).toBe("visible");
    await report(reporters[3]!, post);
    expect(await postState(post)).toMatchObject({ status: "held", moderationStatus: "hidden" });
    expect((await events(post)).map((e) => e.decision)).toContain("auto_hidden");
  });

  it("reports comments the same way and never echoes reporter or author ids", async () => {
    const post = await fx.post(campus.id, author.id);
    const reply = await fx.comment(post, campus.id, author.id);
    const res = await report(reporters[0]!, reply, "doxxing", "comment");
    expect(res.status).toBe(201);
    expect(containsAnyId(await res.json(), [author.id, ...reporters.map((r) => r.id)])).toEqual([]);
    const [row] = await getDb()
      .select({ moderationStatus: schema.comments.moderationStatus })
      .from(schema.comments)
      .where(eq(schema.comments.id, reply));
    expect(row!.moderationStatus).toBe("reported");
  });

  it("rejects reasons outside the list", async () => {
    const post = await fx.post(campus.id, author.id);
    expect((await report(reporters[0]!, post, "misinfo")).status).toBe(400);
  });
});
