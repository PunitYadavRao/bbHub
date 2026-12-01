import { describe, expect, it } from "vitest";
import { app } from "./app.js";

describe("@bbhub/api", () => {
  it("responds healthy on /health", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("bbhub-api");
  });

  it("blocks unauthenticated writes with 401 and admin routes with 401", async () => {
    const postRes = await app.request("/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(postRes.status).toBe(401);

    const adminRes = await app.request("/admin/growth");
    expect(adminRes.status).toBe(401);
  });

  it("returns unauthenticated /me/state cleanly with no-store cache", async () => {
    const res = await app.request("/me/state?ids=");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const data = (await res.json()) as { authenticated: boolean };
    expect(data.authenticated).toBe(false);
  });

  it("reports Google Workspace availability and vouch pending auth guard", async () => {
    const googleRes = await app.request("/auth/google/status");
    expect(googleRes.status).toBe(200);
    const googleBody = (await googleRes.json()) as { enabled: boolean };
    expect(typeof googleBody.enabled).toBe("boolean");

    const vouchPending = await app.request("/auth/verification/vouch/pending");
    expect(vouchPending.status).toBe(401);

    const legalReveal = await app.request("/admin/legal-reveal");
    expect(legalReveal.status).toBe(401);

    const revokeRes = await app.request("/me/revoke-sessions", { method: "POST" });
    expect(revokeRes.status).toBe(401);
  });

  it("issues verification upload slots and validates private upload path", async () => {
    const slotRes = await app.request("/media/verify-upload", { method: "POST" });
    expect(slotRes.status).toBe(200);
    const body = (await slotRes.json()) as { requestId: string; key: string; putUrl: string };
    expect(body.key).toMatch(/^verify\/.*\.webp$/);
    expect(body.putUrl).toContain(body.requestId);
  });
});
