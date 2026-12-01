import { createHash } from "node:crypto";
import type { ModuleKey } from "@bbhub/config";
import { z } from "zod";

export type CampusModuleDefinition<TConfig extends z.ZodTypeAny = z.ZodTypeAny> = {
  key: ModuleKey;
  name: string;
  blurb: string;
  tags: [string, string, string];
  icon: string;
  configSchema: TConfig;
  defaultConfig: z.infer<TConfig>;
};

export const dropConfigSchema = z.object({
  dropHourLocal: z.number().int().min(0).max(23).default(21),
});

export const top10ConfigSchema = z.object({
  snapshotHourLocal: z.number().int().min(0).max(23).default(0),
});

export const messConfigSchema = z.object({
  slots: z.array(z.string()).default(["breakfast", "lunch", "snacks", "dinner"]),
});

export const wordleConfigSchema = z.object({
  enabledDaily: z.boolean().default(true),
});

export const hostelLeagueConfigSchema = z.object({
  hostels: z.array(z.string()).default(["Hostel A", "Hostel B", "Hostel C"]),
});

export const issuesConfigSchema = z.object({
  categories: z.array(z.string()).default(["Wi-Fi", "Water", "Electricity", "Hostel", "Classroom"]),
});

export const qnaConfigSchema = z.object({
  allowApplicantQuestions: z.boolean().default(true),
});

export const benchWarsConfigSchema = z.object({
  includeInGlobal: z.boolean().default(true),
});

export const MODULE_REGISTRY = {
  drop: {
    key: "drop",
    name: "9 PM Daily Drop",
    blurb: "One question at 9 PM in your campus timezone. Top answer wears the 24h crown.",
    tags: ["nightly", "crown", "24h"],
    icon: "crown",
    configSchema: dropConfigSchema,
    defaultConfig: { dropHourLocal: 21 },
  },
  "top-10": {
    key: "top-10",
    name: "Top 10 Today",
    blurb: "The ten posts campus actually cared about, ranked and archived every midnight.",
    tags: ["ranked", "archive", "daily"],
    icon: "trophy",
    configSchema: top10ConfigSchema,
    defaultConfig: { snapshotHourLocal: 0 },
  },
  mess: {
    key: "mess",
    name: "Mess Menu Ratings",
    blurb: "Rate today's dishes before you queue. Know what's worth the walk.",
    tags: ["daily", "utility", "dishes"],
    icon: "cup",
    configSchema: messConfigSchema,
    defaultConfig: { slots: ["breakfast", "lunch", "snacks", "dinner"] },
  },
  wordle: {
    key: "wordle",
    name: "Campus Wordle",
    blurb: "One five-letter word a day. Share your grid, not your name.",
    tags: ["5-letter", "share", "daily"],
    icon: "tiles",
    configSchema: wordleConfigSchema,
    defaultConfig: { enabledDaily: true },
  },
  "hostel-league": {
    key: "hostel-league",
    name: "Hostel League",
    blurb: "Hostels earn points for helpful answers and wins. Weekly table and bragging rights.",
    tags: ["weekly", "team", "league"],
    icon: "hostel",
    configSchema: hostelLeagueConfigSchema,
    defaultConfig: { hostels: ["Hostel A", "Hostel B", "Hostel C"] },
  },
  issues: {
    key: "issues",
    name: "Facilities Issue Board",
    blurb: "Report what's broken in your hostel, upvote it, and track the fix.",
    tags: ["hostels", "upvotes", "status"],
    icon: "megaphone",
    configSchema: issuesConfigSchema,
    defaultConfig: { categories: ["Wi-Fi", "Water", "Electricity", "Hostel", "Classroom"] },
  },
  qna: {
    key: "qna",
    name: "Applicant Q&A",
    blurb: "Prospective students ask honest questions; verified campus students answer.",
    tags: ["applicants", "verified", "search"],
    icon: "bulb",
    configSchema: qnaConfigSchema,
    defaultConfig: { allowApplicantQuestions: true },
  },
  "bench-wars": {
    key: "bench-wars",
    name: "Bench Wars",
    blurb: "Campus vs campus leaderboards for most active benches and funniest drop answers.",
    tags: ["global", "rivalry", "leaderboard"],
    icon: "bars",
    configSchema: benchWarsConfigSchema,
    defaultConfig: { includeInGlobal: true },
  },
} as const satisfies Record<ModuleKey, CampusModuleDefinition>;

export const ALL_MODULES = Object.values(MODULE_REGISTRY);

export function getModuleDefinition(key: ModuleKey): CampusModuleDefinition {
  return MODULE_REGISTRY[key];
}

// ---------------------------------------------------------------------------
// Campus Wordle Pure Logic
// ---------------------------------------------------------------------------

const CAMPUS_WORDLE_WORDS = [
  "BENCH",
  "CHAIW",
  "MAGGI",
  "QUIZZ",
  "EXAMS",
  "GRADE",
  "NOTES",
  "DEANS",
  "STUDY",
  "DORMZ",
  "CLASS",
  "LABS!",
  "BATCH",
  "PROFS",
  "CROWN",
  "TOAST",
  "SLEEP",
  "NIGHT",
  "SQUAD",
  "PIZZA",
  "COFFEE",
  "BOOKS",
  "CHALK",
  "PAPER",
  "LOGIC",
  "GRAPH",
  "STACK",
  "QUEUE",
  "NODES",
  "ALERT",
  "CRUSH",
  "DRAMA",
  "PARTY",
  "FRESH",
  "ALUMZ",
  "SMART",
  "BRAIN",
  "THINK",
  "WRITE",
  "SPEAK",
]
  .map((w) => w.replace(/[^A-Z]/g, "").slice(0, 5))
  .filter((w) => w.length === 5);

export function getDailyCampusWord(campusId: string, dateYmd: string): string {
  const digest = createHash("sha256").update(`${campusId}:${dateYmd}`).digest();
  const idx = digest.readUInt16BE(0) % CAMPUS_WORDLE_WORDS.length;
  return CAMPUS_WORDLE_WORDS[idx] ?? "BENCH";
}

export type WordleCellState = "correct" | "present" | "absent";

export function evaluateWordleGuess(target: string, rawGuess: string): WordleCellState[] {
  const answer = target.toUpperCase().split("");
  const guess = rawGuess.toUpperCase().split("");
  const result: WordleCellState[] = Array(5).fill("absent");
  const remaining: Record<string, number> = {};

  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) {
      result[i] = "correct";
    } else {
      const ch = answer[i] ?? "";
      remaining[ch] = (remaining[ch] ?? 0) + 1;
    }
  }

  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    const ch = guess[i] ?? "";
    const count = remaining[ch] ?? 0;
    if (count > 0) {
      result[i] = "present";
      remaining[ch] = count - 1;
    }
  }

  return result;
}

export function wordleRowToEmoji(states: WordleCellState[]): string {
  return states.map((s) => (s === "correct" ? "🟥" : s === "present" ? "🟨" : "⬜")).join("");
}
