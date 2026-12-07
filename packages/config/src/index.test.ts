import { describe, expect, it } from "vitest";
import {
  ADMIN_ACCESS,
  DEFAULT_UNLOCK_THRESHOLD,
  FREE_EMAIL_DOMAINS,
  getTrustConfig,
  hasAdminRole,
  OTP_CONFIG,
  PORTS,
} from "./index.js";

describe("@bbhub/config", () => {
  it("exposes expected ports and unlock threshold", () => {
    expect(PORTS.web).toBe(3000);
    expect(PORTS.admin).toBe(3001);
    expect(PORTS.api).toBe(4000);
    expect(DEFAULT_UNLOCK_THRESHOLD).toBe(10);
  });

  it("clamps trust level lookup cleanly", () => {
    expect(getTrustConfig(-1).voteWeight).toBe(0.25);
    expect(getTrustConfig(0).linksAllowed).toBe(false);
    expect(getTrustConfig(2).postsPerDay).toBe(30);
    expect(getTrustConfig(99).voteWeight).toBe(1.0);
  });

  it("flags common free email providers", () => {
    expect(FREE_EMAIL_DOMAINS.has("gmail.com")).toBe(true);
    expect(FREE_EMAIL_DOMAINS.has("rishihood.edu.in")).toBe(false);
    expect(OTP_CONFIG.codeDigits).toBe(6);
  });

  it("keeps admin access levels nested and excludes ordinary users", () => {
    for (const role of ADMIN_ACCESS.staff) expect(hasAdminRole(role, "moderation")).toBe(true);
    for (const role of ADMIN_ACCESS.moderation) expect(hasAdminRole(role, "panel")).toBe(true);
    expect(hasAdminRole("user")).toBe(false);
    expect(hasAdminRole("user", "staff")).toBe(false);
    expect(hasAdminRole("campus_mod", "staff")).toBe(false);
    expect(hasAdminRole("data_editor", "moderation")).toBe(false);
    expect(hasAdminRole("data_editor", "panel")).toBe(true);
  });
});
