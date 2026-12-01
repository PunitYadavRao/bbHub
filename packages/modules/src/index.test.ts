import { describe, expect, it } from "vitest";
import { ALL_MODULES, evaluateWordleGuess, getDailyCampusWord, wordleRowToEmoji } from "./index.js";

describe("@bbhub/modules", () => {
  it("registers all 8 campus modules", () => {
    expect(ALL_MODULES).toHaveLength(8);
  });

  it("picks deterministic daily 5-letter wordle words per campus and evaluates guesses", () => {
    const w1 = getDailyCampusWord("campus-1", "2026-12-02");
    const w2 = getDailyCampusWord("campus-1", "2026-12-02");
    expect(w1).toBe(w2);
    expect(w1).toHaveLength(5);

    const exact = evaluateWordleGuess("BENCH", "BENCH");
    expect(exact).toEqual(["correct", "correct", "correct", "correct", "correct"]);
    expect(wordleRowToEmoji(exact)).toBe("🟥🟥🟥🟥🟥");

    const partial = evaluateWordleGuess("BENCH", "CHEEP");
    expect(partial[0]).toBe("present"); // C
    expect(partial[1]).toBe("present"); // H
    expect(partial[2]).toBe("present"); // E
    expect(partial[3]).toBe("absent"); // second E absent
  });
});
