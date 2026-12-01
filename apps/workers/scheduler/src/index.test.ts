import { describe, expect, it } from "vitest";
import { isLocalDropHour } from "./index.js";

describe("@bbhub/worker-scheduler", () => {
  it("detects 9 PM local time in campus timezone (15:30 UTC = 21:00 IST)", () => {
    expect(isLocalDropHour("Asia/Kolkata", new Date("2026-12-02T15:30:00Z"))).toBe(true);
    expect(isLocalDropHour("Asia/Kolkata", new Date("2026-12-02T10:00:00Z"))).toBe(false);
  });
});
