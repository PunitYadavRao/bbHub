import { describe, expect, it } from "vitest";
import { localTimeParts } from "./index.js";

describe("@bbhub/worker-ranker", () => {
  it("resolves campus local hour and YYYY-MM-DD date", () => {
    const parts = localTimeParts("Asia/Kolkata", new Date("2026-12-01T18:35:00Z"));
    expect(parts.dateYmd).toBe("2026-12-02");
    expect(parts.hour).toBe(0);
  });
});
