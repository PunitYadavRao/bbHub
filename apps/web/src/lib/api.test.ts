import { describe, expect, it } from "vitest";
import { getApiBaseUrl, timeAgo } from "./api";

describe("@bbhub/web api helpers", () => {
  it("resolves default API base URL and formats relative timestamps", () => {
    expect(getApiBaseUrl()).toMatch(/^https?:\/\//);
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    expect(timeAgo(fiveMinAgo)).toBe("5m");
  });
});
