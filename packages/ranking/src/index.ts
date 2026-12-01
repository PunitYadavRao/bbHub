import { getTrustConfig, RANKING_CONFIG } from "@bbhub/config";

export type HotScoreInput = {
  /** Weighted upvotes minus weighted downvotes (or raw up - down when weights unavailable) */
  netWeightedVotes: number;
  /** Number of distinct users who commented */
  distinctCommenters?: number;
  /** Creation time in Unix seconds */
  createdAtSec: number;
  /** Half-life constant H in seconds (45000 for campus, 21600 for country/global) */
  halfLifeSec?: number;
  /** Reference epoch in Unix seconds */
  epochSec?: number;
};

/**
 * Reddit-style fixed hot score:
 *   hot = sign(s) * log10(max(|s|, 1)) + (t_created - t_0) / H
 * where s = netWeightedVotes + 0.5 * distinctCommenters
 */
export function computeHotScore(input: HotScoreInput): number {
  const {
    netWeightedVotes,
    distinctCommenters = 0,
    createdAtSec,
    halfLifeSec = RANKING_CONFIG.campusHalfLifeSec,
    epochSec = RANKING_CONFIG.epochSec,
  } = input;

  const s = netWeightedVotes + 0.5 * distinctCommenters;
  const order = Math.log10(Math.max(Math.abs(s), 1));
  const sign = s > 0 ? 1 : s < 0 ? -1 : 0;
  const seconds = createdAtSec - epochSec;
  return Number((sign * order + seconds / halfLifeSec).toFixed(7));
}

export type GlobalHotInput = HotScoreInput & {
  activeCampusMembers: number;
  firstHourVotes: number;
  isModerationClean: boolean;
};

/**
 * Global feed fairness:
 * A 40,000-student campus should not drown a 400-student campus.
 * Subtracts log10(activeMembers) * fairnessFactor and enforces minimum early velocity.
 */
export function computeGlobalHotScore(input: GlobalHotInput): number | null {
  if (!input.isModerationClean) return null;
  if (input.firstHourVotes < RANKING_CONFIG.globalMinFirstHourVotes) return null;

  const base = computeHotScore({
    ...input,
    halfLifeSec: input.halfLifeSec ?? RANKING_CONFIG.globalHalfLifeSec,
  });

  const sizePenalty =
    Math.log10(Math.max(input.activeCampusMembers, 10)) * RANKING_CONFIG.globalFairnessFactor;

  return Number((base - sizePenalty).toFixed(7));
}

export function trustVoteWeight(trustLevel: number, isVouchRestricted = false): number {
  const base = getTrustConfig(trustLevel).voteWeight;
  return isVouchRestricted ? Math.min(base, 0.25) : base;
}

/**
 * Down-weight bursts from the same IP hash or accounts created on the same day.
 */
export function burstAdjustedVoteWeight(
  baseWeight: number,
  sameIpVotesOnTarget: number,
  sameDayAccountVotesOnTarget: number,
): number {
  const ipFactor = sameIpVotesOnTarget > 3 ? 1 / (1 + sameIpVotesOnTarget - 3) : 1;
  const cohortFactor = sameDayAccountVotesOnTarget > 5 ? 0.5 : 1;
  return Number((baseWeight * ipFactor * cohortFactor).toFixed(4));
}

export type BenchWarsCampusInput = {
  campusId: string;
  postsLast7d: number;
  commentsLast7d: number;
  topDropUpvotes: number;
  activeMembers: number;
};

export function computeBenchWarsActivityScore(input: BenchWarsCampusInput): number {
  const raw = input.postsLast7d * 3 + input.commentsLast7d + input.topDropUpvotes * 2;
  const perCapitaBoost = raw / Math.sqrt(Math.max(input.activeMembers, 10));
  return Number((raw * 0.4 + perCapitaBoost * 10).toFixed(2));
}
