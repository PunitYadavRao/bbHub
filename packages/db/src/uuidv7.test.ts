import { describe, expect, it } from "vitest";
import { uuidv7 } from "./uuidv7.js";

describe("@bbhub/db uuidv7", () => {
  it("generates RFC 9562 v7 UUIDs that sort monotonically by timestamp", () => {
    const a = uuidv7(1_760_000_000_000);
    const b = uuidv7(1_760_000_000_050);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(b > a).toBe(true);
  });
});
