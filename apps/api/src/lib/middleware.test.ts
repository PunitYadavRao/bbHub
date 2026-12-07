import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { type ActorContext, type ApiEnv, requireAdmin } from "./middleware.js";

function actor(role: string, status = "active"): ActorContext {
  return {
    userId: "01900000-0000-7000-8000-000000000001",
    handle: null,
    role,
    status,
    trustLevel: 0,
    karma: 0,
    createdAt: new Date(),
    memberships: [],
  };
}

function appFor(current: ActorContext | null) {
  const app = new Hono<ApiEnv>();
  app.use("*", async (c, next) => {
    c.set("actor", current);
    return next();
  });
  app.get("/panel", requireAdmin(), (c) => c.json({ ok: true }));
  app.get("/moderation", requireAdmin("moderation"), (c) => c.json({ ok: true }));
  app.get("/staff", requireAdmin("staff"), (c) => c.json({ ok: true }));
  return app;
}

async function statusOf(current: ActorContext | null, path: string) {
  return (await appFor(current).request(path)).status;
}

describe("requireAdmin", () => {
  it("returns 401 without a session", async () => {
    expect(await statusOf(null, "/panel")).toBe(401);
  });

  it("returns 403 for ordinary users at every level", async () => {
    for (const path of ["/panel", "/moderation", "/staff"]) {
      expect(await statusOf(actor("user"), path)).toBe(403);
    }
  });

  it("narrows by level", async () => {
    expect(await statusOf(actor("campus_mod"), "/moderation")).toBe(200);
    expect(await statusOf(actor("campus_mod"), "/staff")).toBe(403);
    expect(await statusOf(actor("data_editor"), "/panel")).toBe(200);
    expect(await statusOf(actor("data_editor"), "/moderation")).toBe(403);
    expect(await statusOf(actor("staff"), "/staff")).toBe(200);
  });

  it("blocks admins whose own account is restricted", async () => {
    expect(await statusOf(actor("super_admin", "shadowbanned"), "/panel")).toBe(403);
    expect(await statusOf(actor("staff", "limited"), "/staff")).toBe(403);
  });
});
