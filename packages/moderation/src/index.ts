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

export type ModerationDecision = {
  action: "allow" | "hold" | "reject";
  reasons: string[];
  scrubbedText: string;
  flags: Record<string, unknown>;
};

export async function moderateContent(input: {
  text: string;
  imageUrls?: string[];
  openAiApiKey?: string;
}): Promise<ModerationDecision> {
  const pii = scrubPii(input.text);
  const words = checkTextWords(input.text);
  const reasons: string[] = [];

  if (pii.hasPii) {
    reasons.push(`pii:${pii.matches.map((m) => m.kind).join(",")}`);
  }
  if (words.severe) {
    reasons.push("severe_abuse");
  } else if (words.flagged) {
    reasons.push("harassment_language");
  }

  let openAiFlagged = false;
  let openAiCategories: Record<string, boolean> = {};

  if (input.openAiApiKey) {
    try {
      const contentItems: Array<
        { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }
      > = [{ type: "text", text: input.text }];

      for (const url of input.imageUrls ?? []) {
        contentItems.push({ type: "image_url", image_url: { url } });
      }

      const res = await fetch("https://api.openai.com/v1/moderations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${input.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: "omni-moderation-latest",
          input: contentItems,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ flagged?: boolean; categories?: Record<string, boolean> }>;
        };
        const first = data.results?.[0];
        if (first?.flagged) {
          openAiFlagged = true;
          openAiCategories = first.categories ?? {};
          reasons.push("openai_moderation_flagged");
        }
      }
    } catch {
      // Fail open to local rules + report queue if external moderation API times out
    }
  }

  let action: ModerationDecision["action"] = "allow";
  if (words.severe || openAiFlagged) {
    action = "hold";
  } else if (pii.hasPii || words.flagged) {
    action = "hold";
  }

  return {
    action,
    reasons,
    scrubbedText: pii.scrubbedText,
    flags: {
      piiMatches: pii.matches.length,
      wordHits: words.hits.length,
      openAiFlagged,
      openAiCategories,
    },
  };
}

export function shouldAutoHideByReports(weightedReportSum: number): boolean {
  return weightedReportSum >= MODERATION_CONFIG.autoHideWeightedReports;
}
