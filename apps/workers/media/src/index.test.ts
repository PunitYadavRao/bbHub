import { describe, expect, it } from "vitest";
import worker from "./index.js";

describe("@bbhub/worker-media", () => {
  it("exports queue handler", () => {
    expect(typeof worker.queue).toBe("function");
  });
});
