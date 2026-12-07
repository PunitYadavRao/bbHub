/**
 * Phase 4 security checks against a real database:
 *  - every /admin route refuses signed-out visitors (401) and students (403)
 *  - no public or student-facing response carries another person's user id
 *  - an expired ban lifts itself and is logged
 */
import { getDb, schema, uuidv7 } from "@bbhub/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { containsAnyId, Fixture, hasTestDatabase, type TestUser } from "./test/harness.js";
import { app } from "./app.js";

const todayIst = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function routesUnder(predicate: (path: string) => boolean) {
  const seen = new Set<string>();
  return app.routes
    .filter((r) => r.method !== "ALL" && predicate(r.path) && !r.path.includes("*"))
    .filter((r) => {
      const key = `${r.method} ${r.path}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

describe.skipIf(!hasTestDatabase)("security (database)", () => {
  const fx = new Fixture();
  let campus: { id: string; slug: string };
  let author: TestUser;
  let replier: TestUser;
  let reporter: TestUser;
  let viewer: TestUser;
  let postId: string;
  let others: string[];
  const handle = `itsec${Date.now() % 1_000_000}`;

  beforeAll(async () => {
    campus = await fx.campus();
    author = await fx.user({ campusId: campus.id, handle });
    replier = await fx.user({ campusId: campus.id });
    reporter = await fx.user({ campusId: campus.id });
    viewer = await fx.user({ campusId: campus.id });
    postId = await fx.post(campus.id, author.id, "a public post about the library");
    await fx.comment(postId, campus.id, replier.id, "a public reply");
    await app.request("/reports", {
      method: "POST",
      headers: reporter.headers,
      body: JSON.stringify({ targetType: "post", targetId: postId, reason: "spam" }),
    });
    const now = new Date();
    await getDb()
      .insert(schema.drops)
      .values({
        id: uuidv7(),
        campusId: campus.id,
        question: "Security drop question?",
        opensAt: new Date(now.getTime() - 3_600_000),
        closesAt: new Date(now.getTime() + 3_600_000),
      });
    others = [author.id, replier.id, reporter.id];
  });

  afterAll(() => fx.cleanup());

  function fillPath(path: string) {
    return path
      .replace(/:(campusSlug|slug|campus)\b/g, campus.slug)
      .replace(/:handle\b/g, handle)
      .replace(/:date\b/g, todayIst())
      .replace(/:(postId|id)\b/g, postId)
      .replace(/:[A-Za-z]+/g, uuidv7());
  }

  it("refuses every /admin route to signed-out visitors and students", async () => {
    const student = await fx.user({ campusId: campus.id });
    const adminRoutes = routesUnder((p) => p.startsWith("/admin"));
    expect(adminRoutes.length).toBeGreaterThan(20);
    for (const r of adminRoutes) {
      const url = fillPath(r.path);
      const init = { method: r.method, body: r.method === "GET" ? undefined : "{}" };
      const anon = await app.request(url, {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      expect(anon.status, `${r.method} ${r.path} (signed out)`).toBe(401);
      const asStudent = await app.request(url, { ...init, headers: student.headers });
      expect(asStudent.status, `${r.method} ${r.path} (student)`).toBe(403);
    }
  });

  it("never sends user ids to signed-out visitors or to other students", async () => {
    const publicRoutes = routesUnder((p) => !p.startsWith("/admin")).filter(
      (r) => r.method === "GET",
    );
    expect(publicRoutes.length).toBeGreaterThan(10);
    const queries = `?campusSlug=${campus.slug}&scope=campus&sort=latest&slug=${campus.slug}`;
    let checked = 0;
    for (const r of publicRoutes) {
      const url = `${fillPath(r.path)}${queries}`;
      for (const headers of [undefined, viewer.headers]) {
        const res = await app.request(url, { headers });
        if (!(res.headers.get("content-type") ?? "").includes("json")) continue;
        const body = await res.json();
        checked += 1;
        expect(containsAnyId(body, others), `${r.path} ${headers ? "viewer" : "anon"}`).toEqual([]);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it("gives a signed-in student only their own id", async () => {
    const res = await app.request(`/me/state?campusSlug=${campus.slug}`, {
      headers: author.headers,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(containsAnyId(body, [replier.id, reporter.id, viewer.id])).toEqual([]);
  });

  it("lifts an expired ban on the next request and logs it", async () => {
    const banned = await fx.user({ campusId: campus.id, status: "banned" });
    await getDb()
      .update(schema.users)
      .set({ bannedUntil: new Date(Date.now() - 60_000), banReason: "test" })
      .where(eq(schema.users.id, banned.id));
    const res = await app.request("/me/state", { headers: banned.headers });
    expect(res.status).toBe(200);
    const [row] = await getDb().select().from(schema.users).where(eq(schema.users.id, banned.id));
    expect(row).toMatchObject({ status: "active", bannedUntil: null, banReason: null });
    const events = await getDb()
      .select()
      .from(schema.moderationEvents)
      .where(eq(schema.moderationEvents.targetId, banned.id));
    expect(events.map((e) => e.decision)).toEqual(["ban_expired"]);

    const stillBanned = await fx.user({ campusId: campus.id, status: "banned" });
    await getDb()
      .update(schema.users)
      .set({ bannedUntil: new Date(Date.now() + 86_400_000) })
      .where(eq(schema.users.id, stillBanned.id));
    await app.request("/me/state", { headers: stillBanned.headers });
    const [still] = await getDb()
      .select({ status: schema.users.status })
      .from(schema.users)
      .where(eq(schema.users.id, stillBanned.id));
    expect(still!.status).toBe("banned");
  });
});
