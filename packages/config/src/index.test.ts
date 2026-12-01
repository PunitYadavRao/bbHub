import { describe, expect, it } from "vitest";
import {
  DEFAULT_UNLOCK_THRESHOLD,
  FREE_EMAIL_DOMAINS,
  getTrustConfig,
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
});
