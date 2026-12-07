import { MODERATION_CONFIG } from "@bbhub/config";
import { describe, expect, it } from "vitest";
import {
  computeDuplicateTextHash,
  decide,
  LOCAL_MODEL,
  moderate,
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
        JSON.stringify({
          model: "omni-moderation-2024-09-26",
          results: [{ flagged: true, category_scores: { harassment: 0.97, violence: 0.01 } }],
        }),
        { status: 200 },
      )) as typeof fetch;

    try {
      const flagged = await moderateContent({
        text: "innocent text",
        imageUrls: ["https://media.bbhub.app/m/2026/12/test/480.webp"],
        openAiApiKey: "test-key",
      });
      expect(flagged.action).toBe("hold");
      expect(flagged.reasons).toContain("openai_flagged");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("normalizes duplicate text hashes and checks report auto-hide threshold", () => {
    expect(computeDuplicateTextHash("Hello   world")).toBe(computeDuplicateTextHash("hello world"));
    expect(shouldAutoHideByReports(4.5)).toBe(false);
    expect(shouldAutoHideByReports(5)).toBe(true);
  });

  describe("moderate()", () => {
    const okFetch = (scores: Record<string, number>, flagged = false) =>
      (async () =>
        new Response(
          JSON.stringify({
            model: "omni-moderation-2024-09-26",
            results: [{ flagged, category_scores: scores }],
          }),
          { status: 200 },
        )) as unknown as typeof fetch;

    it("uses the local rules alone without a key", async () => {
      const clean = await moderate("Mess paneer was rubber again");
      expect(clean).toMatchObject({
        decision: "approve",
        model_name: LOCAL_MODEL.name,
        model_version: LOCAL_MODEL.version,
        scores: {},
      });
      const pii = await moderate("call him on 9876543210");
      expect(pii.decision).toBe("hide");
      expect(pii.scores["rules:personal_info"]).toBe(1);
      expect(pii.scrubbedText).not.toContain("9876543210");
    });

    it("decides from OpenAI category scores using the config thresholds", async () => {
      const { hideAt, reviewAt } = MODERATION_CONFIG.model;
      const hide = await moderate("x", { openAiApiKey: "k", fetchImpl: okFetch({ hate: hideAt }) });
      expect(hide.decision).toBe("hide");
      expect(hide.model_name).toBe("omni-moderation-latest+bbhub-rules");
      expect(hide.model_version).toBe("omni-moderation-2024-09-26+v1");

      const review = await moderate("x", {
        openAiApiKey: "k",
        fetchImpl: okFetch({ harassment: reviewAt + 0.01 }),
      });
      expect(review.decision).toBe("review");

      const ok = await moderate("x", { openAiApiKey: "k", fetchImpl: okFetch({ hate: 0.01 }) });
      expect(ok.decision).toBe("approve");
      expect(ok.scores.hate).toBe(0.01);
    });

    it("sends a flagged-but-low-score item to review", async () => {
      const res = await moderate("x", {
        openAiApiKey: "k",
        fetchImpl: okFetch({ harassment: 0.2 }, true),
      });
      expect(res.decision).toBe("review");
    });

    it("falls back to the local rules when OpenAI errors or times out", async () => {
      const failing = (async () =>
        new Response("nope", { status: 500 })) as unknown as typeof fetch;
      const res = await moderate("kys", { openAiApiKey: "k", fetchImpl: failing });
      expect(res).toMatchObject({ decision: "hide", model_name: LOCAL_MODEL.name });
      expect(res.reasons).toContain("openai_unavailable");

      const hanging = ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        })) as unknown as typeof fetch;
      const slow = await moderate("hello", {
        openAiApiKey: "k",
        fetchImpl: hanging,
        timeoutMs: 20,
      });
      expect(slow.decision).toBe("approve");
      expect(slow.reasons).toContain("openai_unavailable");
    });

    it("decide() maps the top score onto the thresholds", () => {
      expect(decide({})).toBe("approve");
      expect(decide({ a: 0.2, b: 0.9 })).toBe("hide");
      expect(decide({ a: 0.6 }, { hideAt: 0.95, reviewAt: 0.5 })).toBe("review");
    });
  });
});
