import { describe, expect, it } from "vitest";
import {
  burstAdjustedVoteWeight,
  computeBenchWarsActivityScore,
  computeGlobalHotScore,
  computeHotScore,
  trustVoteWeight,
} from "./index.js";

describe("@bbhub/ranking", () => {
  it("orders higher-voted posts above lower-voted posts and handles zero/negative votes", () => {
    const t = 1_760_000_000;
    const neg = computeHotScore({ netWeightedVotes: -10, createdAtSec: t });
    const zero = computeHotScore({ netWeightedVotes: 0, createdAtSec: t });
    const low = computeHotScore({ netWeightedVotes: 2, createdAtSec: t });
    const high = computeHotScore({ netWeightedVotes: 25, distinctCommenters: 6, createdAtSec: t });
    expect(neg).toBeLessThan(zero);
    expect(zero).toBeLessThan(low);
    expect(high).toBeGreaterThan(low);
  });

  it("requires 10x votes to beat a post created one half-life later", () => {
    const t0 = 1_760_000_000;
    const olderWith100 = computeHotScore({ netWeightedVotes: 100, createdAtSec: t0 });
    const newerWith10 = computeHotScore({ netWeightedVotes: 10, createdAtSec: t0 + 45_000 });
    expect(Math.abs(olderWith100 - newerWith10)).toBeLessThan(0.001);
  });

  it("applies global fairness size normalization, moderation gate, and velocity gate", () => {
    const t = 1_760_000_000;
    expect(
      computeGlobalHotScore({
        netWeightedVotes: 20,
        createdAtSec: t,
        activeCampusMembers: 500,
        firstHourVotes: 10,
        isModerationClean: false,
      }),
    ).toBeNull();

    expect(
      computeGlobalHotScore({
        netWeightedVotes: 10,
        createdAtSec: t,
        activeCampusMembers: 500,
        firstHourVotes: 2,
        isModerationClean: true,
      }),
    ).toBeNull();

    const smallCampus = computeGlobalHotScore({
      netWeightedVotes: 30,
      createdAtSec: t,
      activeCampusMembers: 400,
      firstHourVotes: 10,
      isModerationClean: true,
    });
    const hugeCampus = computeGlobalHotScore({
      netWeightedVotes: 30,
      createdAtSec: t,
      activeCampusMembers: 40_000,
      firstHourVotes: 10,
      isModerationClean: true,
    });
    expect(smallCampus).not.toBeNull();
    expect(hugeCampus).not.toBeNull();
    expect(smallCampus!).toBeGreaterThan(hugeCampus!);
  });

  it("weights trust levels and burst attenuation", () => {
    expect(trustVoteWeight(0)).toBe(0.25);
    expect(trustVoteWeight(3)).toBe(1.0);
    expect(trustVoteWeight(2, true)).toBe(0.25);
    expect(burstAdjustedVoteWeight(1.0, 2, 2)).toBe(1.0);
    expect(burstAdjustedVoteWeight(1.0, 2, 8)).toBe(0.5);
    expect(burstAdjustedVoteWeight(1.0, 6, 8)).toBeLessThan(0.25);
  });

  it("computes bench wars activity scores", () => {
    const score = computeBenchWarsActivityScore({
      campusId: "c1",
      postsLast7d: 50,
      commentsLast7d: 200,
      topDropUpvotes: 40,
      activeMembers: 100,
    });
    expect(score).toBeGreaterThan(0);
  });
});
