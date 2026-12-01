import { describe, expect, it } from "vitest";
import {
  computeDuplicateTextHash,
  moderateContent,
  scrubPii,
  shouldAutoHideByReports,
} from "./index.js";

describe("@bbhub/moderation", () => {
  it("detects and masks phone numbers, emails, and roll numbers", () => {
    const res = scrubPii("Call Rahul at 9876543210 or rahul@iitd.ac.in roll 2024BTCS101");
    expect(res.hasPii).toBe(true);
    expect(res.matches.map((m) => m.kind)).toEqual(["email", "phone", "roll_number"]);
    expect(res.scrubbedText).not.toContain("9876543210");
    expect(res.scrubbedText).not.toContain("rahul@iitd.ac.in");
  });

  it("holds posts with PII or severe harassment and allows clean campus banter", async () => {
    const clean = await moderateContent({ text: "Today's mess paneer tasted like rubber." });
    expect(clean.action).toBe("allow");

    const doxx = await moderateContent({ text: "His number is 9876543210 go spam him" });
    expect(doxx.action).toBe("hold");
    expect(doxx.reasons).toContain("pii:phone");

    const severe = await moderateContent({ text: "kys right now" });
    expect(severe.action).toBe("hold");
    expect(severe.reasons).toContain("severe_abuse");

    const harass = await moderateContent({ text: "that guy is a total chutiya" });
    expect(harass.action).toBe("hold");
    expect(harass.reasons).toContain("harassment_language");
  });

  it("supports optional OpenAI omni-moderation-latest API flagging", async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ results: [{ flagged: true, categories: { harassment: true } }] }),
        { status: 200 },
      )) as typeof fetch;

    try {
      const flagged = await moderateContent({
        text: "innocent text",
        imageUrls: ["https://media.bbhub.app/m/2026/12/test/480.webp"],
        openAiApiKey: "test-key",
      });
      expect(flagged.action).toBe("hold");
      expect(flagged.reasons).toContain("openai_moderation_flagged");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("normalizes duplicate text hashes and checks report auto-hide threshold", () => {
    expect(computeDuplicateTextHash("Hello   world")).toBe(computeDuplicateTextHash("hello world"));
    expect(shouldAutoHideByReports(4.5)).toBe(false);
    expect(shouldAutoHideByReports(5)).toBe(true);
  });
});
