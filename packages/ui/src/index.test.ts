import { describe, expect, it } from "vitest";
import { hashCampusColor } from "./index.js";

describe("@bbhub/ui", () => {
  it("generates deterministic monogram colors per campus id", () => {
    expect(hashCampusColor("abc")).toBe(hashCampusColor("abc"));
    expect(hashCampusColor("abc")).toMatch(/^#[0-9A-F]{6}$/i);
  });
});
