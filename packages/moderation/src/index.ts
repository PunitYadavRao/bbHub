import { createHash } from "node:crypto";
import { MODERATION_CONFIG } from "@bbhub/config";

export type PiiMatch = {
  kind: "phone" | "email" | "roll_number" | "aadhaar";
  snippet: string;
};

export type PiiScrubResult = {
  hasPii: boolean;
  matches: PiiMatch[];
  scrubbedText: string;
};

const PHONE_REGEX = /(?:\+?\d{1,3}[\s-]?)?\b[6-9]\d{9}\b/g;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const ROLL_REGEX = /\b(?:20\d{2}[A-Z]{2,5}\d{2,5}|\d{2}[A-Z]{2,4}\d{3,5})\b/g;
const AADHAAR_REGEX = /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g;

/**
 * Scrubs and detects potential doxxing PII (phone numbers, emails, roll numbers, Aadhaar-like IDs).
 */
export function scrubPii(text: string): PiiScrubResult {
  const matches: PiiMatch[] = [];
  let scrubbed = text;

  const collectAndMask = (regex: RegExp, kind: PiiMatch["kind"], replacement: string) => {
    scrubbed = scrubbed.replace(regex, (found) => {
      matches.push({ kind, snippet: `${found.slice(0, 2)}***` });
      return replacement;
    });
  };

  collectAndMask(EMAIL_REGEX, "email", "[redacted-email]");
  collectAndMask(PHONE_REGEX, "phone", "[redacted-phone]");
  collectAndMask(ROLL_REGEX, "roll_number", "[redacted-id]");
  collectAndMask(AADHAAR_REGEX, "aadhaar", "[redacted-govt-id]");

  return {
    hasPii: matches.length > 0,
    matches,
    scrubbedText: scrubbed,
  };
}

const SEVERE_WORDS = new Set(["nigger", "nigga", "faggot", "rape", "kys", "suicide", "doxx"]);

const HARASSMENT_WORDS = new Set([
  "fuck",
  "bitch",
  "cunt",
  "slut",
  "whore",
  "chutiya",
  "bhenchod",
  "madarchod",
  "randi",
  "gandu",
  "harami",
]);

export function checkTextWords(text: string): {
  severe: boolean;
  flagged: boolean;
  hits: string[];
} {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const hits: string[] = [];
  let severe = false;

  for (const token of tokens) {
    if (SEVERE_WORDS.has(token)) {
      severe = true;
      hits.push(token);
    } else if (HARASSMENT_WORDS.has(token)) {
      hits.push(token);
    }
  }

  return { severe, flagged: hits.length > 0, hits };
}

export function computeDuplicateTextHash(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ");
  return createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

export type ModerateDecision = "approve" | "review" | "hide";

export type ModerateResult = {
  decision: ModerateDecision;
  /** 0..1 per category; local rule scores are prefixed "rules:". */
  scores: Record<string, number>;
  reasons: string[];
  model_name: string;
  model_version: string;
  scrubbedText: string;
};

export const LOCAL_MODEL = { name: "bbhub-rules", version: "v1" } as const;
export const OPENAI_MODEL = "omni-moderation-latest";

/** Local rule scores. Anything that used to be held (PII, slurs, abuse words) scores 1. */
function localScores(text: string): { scores: Record<string, number>; reasons: string[] } {
  const pii = scrubPii(text);
  const words = checkTextWords(text);
  const scores: Record<string, number> = {};
  const reasons: string[] = [];
  if (pii.hasPii) {
    scores["rules:personal_info"] = 1;
    reasons.push(`pii:${[...new Set(pii.matches.map((m) => m.kind))].join(",")}`);
  }
  if (words.severe) {
    scores["rules:severe_abuse"] = 1;
    reasons.push("severe_abuse");
  } else if (words.flagged) {
    scores["rules:harassment"] = 1;
    reasons.push("harassment_language");
  }
  return { scores, reasons };
}

export function decide(
  scores: Record<string, number>,
  thresholds: { hideAt: number; reviewAt: number } = MODERATION_CONFIG.model,
): ModerateDecision {
  const top = Math.max(0, ...Object.values(scores));
  if (top >= thresholds.hideAt) return "hide";
  if (top >= thresholds.reviewAt) return "review";
  return "approve";
}

type OpenAiModerationResponse = {
  model?: string;
  results?: Array<{ flagged?: boolean; category_scores?: Record<string, number> }>;
};

/**
 * Scores text (and optional images) and decides: approve, review (stays up, joins the queue)
 * or hide (held until a moderator approves). Uses OpenAI omni-moderation when a key is given and
 * the local rules always; if OpenAI fails or times out, the local rules decide alone.
 */
export async function moderate(
  text: string,
  opts: {
    openAiApiKey?: string;
    imageUrls?: string[];
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<ModerateResult> {
  const local = localScores(text);
  const scores: Record<string, number> = { ...local.scores };
  const reasons = [...local.reasons];
  let modelName: string = LOCAL_MODEL.name;
  let modelVersion: string = LOCAL_MODEL.version;
  let flaggedByModel = false;

  if (opts.openAiApiKey) {
    const input: Array<
      { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
    > = [];
    if (text.trim()) input.push({ type: "text", text });
    for (const url of opts.imageUrls ?? []) input.push({ type: "image_url", image_url: { url } });

    try {
      const res = await (opts.fetchImpl ?? fetch)("https://api.openai.com/v1/moderations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${opts.openAiApiKey}`,
        },
        body: JSON.stringify({ model: OPENAI_MODEL, input }),
        signal: AbortSignal.timeout(opts.timeoutMs ?? MODERATION_CONFIG.model.timeoutMs),
      });
      if (!res.ok) throw new Error(`OpenAI moderation ${res.status}`);
      const data = (await res.json()) as OpenAiModerationResponse;
      const result = data.results?.[0];
      for (const [category, score] of Object.entries(result?.category_scores ?? {})) {
        if (typeof score === "number") scores[category] = Number(score.toFixed(4));
      }
      if (result?.flagged) {
        flaggedByModel = true;
        reasons.push("openai_flagged");
      }
      modelName = `${OPENAI_MODEL}+${LOCAL_MODEL.name}`;
      modelVersion = `${data.model ?? OPENAI_MODEL}+${LOCAL_MODEL.version}`;
    } catch {
      // Fail open to the local rules; reports and moderators still catch the rest.
      reasons.push("openai_unavailable");
    }
  }

  // If the model flags it but no score crosses our thresholds, a person still takes a look.
  const decision = decide(scores);
  return {
    decision: flaggedByModel && decision === "approve" ? "review" : decision,
    scores,
    reasons,
    model_name: modelName,
    model_version: modelVersion,
    scrubbedText: scrubPii(text).scrubbedText,
  };
}

/** @deprecated Older shape kept for the media worker: "hold" when moderate() says hide. */
export type ModerationDecision = {
  action: "allow" | "hold" | "reject";
  reasons: string[];
  scrubbedText: string;
  flags: Record<string, unknown>;
};

/** @deprecated Use moderate(). */
export async function moderateContent(input: {
  text: string;
  imageUrls?: string[];
  openAiApiKey?: string;
}): Promise<ModerationDecision> {
  const result = await moderate(input.text, {
    openAiApiKey: input.openAiApiKey,
    imageUrls: input.imageUrls,
  });
  return {
    action: result.decision === "hide" ? "hold" : "allow",
    reasons: result.reasons,
    scrubbedText: result.scrubbedText,
    flags: { scores: result.scores, model: result.model_name },
  };
}

export function shouldAutoHideByReports(weightedReportSum: number): boolean {
  return weightedReportSum >= MODERATION_CONFIG.autoHideWeightedReports;
}
