import { getDb, schema } from "@bbhub/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Fixture, hasTestDatabase, type TestUser } from "./test/harness.js";
import { app } from "./app.js";

describe.skipIf(!hasTestDatabase)("moderate() on new content (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let author: TestUser;

  beforeAll(async () => {
    campus = await fx.campus();
    author = await fx.user({ campusId: campus.id });
  });

  afterAll(() => fx.cleanup());

  async function createPost(body: string) {
    const res = await app.request("/posts", {
      method: "POST",
      headers: author.headers,
      body: JSON.stringify({
        campusId: campus.id,
        body,
        idempotencyKey: `itest-${crypto.randomUUID()}`,
      }),
    });
    expect(res.status).toBe(201);
    const json = (await res.json()) as { post?: { id: string }; id?: string };
    return json.post?.id ?? json.id!;
  }

  async function modelEvents(targetId: string) {
    return getDb()
      .select()
      .from(schema.moderationEvents)
      .where(eq(schema.moderationEvents.targetId, targetId));
  }

  it("approves clean posts and logs the model decision", async () => {
    const id = await createPost("The mess dal was actually good today");
    const [post] = await getDb().select().from(schema.posts).where(eq(schema.posts.id, id));
    expect(post).toMatchObject({ status: "visible", moderationStatus: "approved" });
    const events = await modelEvents(id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      source: "model",
      decision: "approve",
      modelName: "bbhub-rules",
      modelVersion: "v1",
      actorId: null,
    });
  });

  it("holds a post with a phone number and logs why", async () => {
    const id = await createPost("call him at 9876543210 lol");
    const [post] = await getDb().select().from(schema.posts).where(eq(schema.posts.id, id));
    expect(post).toMatchObject({ status: "held", moderationStatus: "hidden" });
    expect(post!.hiddenAt).toBeInstanceOf(Date);
    const [event] = await modelEvents(id);
    expect(event).toMatchObject({ decision: "hide", reason: "pii:phone" });
    expect(event!.scores).toEqual({ "rules:personal_info": 1 });
  });

  it("holds an abusive reply and logs it against the comment", async () => {
    const postId = await fx.post(campus.id, author.id);
    const res = await app.request("/comments", {
      method: "POST",
      headers: author.headers,
      body: JSON.stringify({ postId, body: "kys honestly" }),
    });
    expect([200, 201]).toContain(res.status);
    const { comment } = (await res.json()) as { comment: { id: string; status: string } };
    expect(comment.status).toBe("held");
    const [event] = await modelEvents(comment.id);
    expect(event).toMatchObject({ targetType: "comment", source: "model", decision: "hide" });
  });
});
