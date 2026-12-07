import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Fixture, hasTestDatabase, type TestUser } from "./test/harness.js";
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
