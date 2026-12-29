export const LINE_WORD_LIMIT = 26;

/**
 * Props and buzzwords that make a line sound like a machine rather than a
 * person who has actually looked at the thing they are describing.
 */
export const BANNED_PROPS = [
  "container ship",
  "fighter jet",
  "Swiss watch",
  "symphony",
  "spreadsheet",
  "ballet",
  "rollercoaster",
  "fever dream",
  "chaos",
  "unhinged",
  "delve",
  "tapestry",
] as const;

export type LineStyleCode =
  | "banned_word"
  | "banned_template"
  | "too_many_words"
  | "hashtag"
  | "emoji"
  | "preamble"
  | "exclamation";

export interface LineStyleIssue {
  code: LineStyleCode;
  detail: string;
}

export interface LineStyleCheck {
  ok: boolean;
  issues: LineStyleIssue[];
}

const BANNED_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bcontainer[\s-]+ships?\b/i, label: "container ship" },
  { pattern: /\bfighter[\s-]+jets?\b/i, label: "fighter jet" },
  { pattern: /\bswiss[\s-]+watch(?:es)?\b/i, label: "Swiss watch" },
  { pattern: /\bsymphon(?:y|ies)\b/i, label: "symphony" },
  { pattern: /\bspreadsheets?\b/i, label: "spreadsheet" },
  { pattern: /\bballets?\b/i, label: "ballet" },
  { pattern: /\broller[\s-]?coasters?\b/i, label: "rollercoaster" },
  { pattern: /\bfever[\s-]+dreams?\b/i, label: "fever dream" },
  { pattern: /\bchaos\b/i, label: "chaos" },
  { pattern: /\bunhinged\b/i, label: "unhinged" },
  { pattern: /\bdelv(?:e|es|ed|ing)\b/i, label: "delve" },
  { pattern: /\btapestr(?:y|ies)\b/i, label: "tapestry" },
];

const LIKE_TRYING_PATTERN = /\blike\s+(?:a|an)\s+[^.!?;:]{1,80}?\btrying\s+to\b/i;
const HASHTAG_PATTERN = /(?:^|\s)#[\p{L}\p{N}_]+/u;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;
const PREAMBLE_PATTERN =
  /^(?:here(?:'s| is| are)\b|sure[,:]|okay[,:]|try this\b|line\s*\d*\s*:|verdict\s*:|simile\s*:|metaphor\s*:|analogy\s*:|one[- ]liner\s*:)/i;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/u).filter(Boolean).length;
}

export function inspectLineStyle(raw: string): LineStyleCheck {
  const text = raw.trim();
  const issues: LineStyleIssue[] = [];

  for (const { pattern, label } of BANNED_PATTERNS) {
    if (pattern.test(text)) {
      issues.push({ code: "banned_word", detail: `contains the banned prop or buzzword "${label}"` });
      break;
    }
  }

  if (LIKE_TRYING_PATTERN.test(text)) {
    issues.push({
      code: "banned_template",
      detail: 'uses the banned "like a ... trying to ..." template',
    });
  }

  const words = countWords(text);
  if (words > LINE_WORD_LIMIT) {
    issues.push({
      code: "too_many_words",
      detail: `has ${words} words; the cap is ${LINE_WORD_LIMIT}`,
    });
  }

  if (HASHTAG_PATTERN.test(text)) {
    issues.push({ code: "hashtag", detail: "contains a hashtag" });
  }

  if (EMOJI_PATTERN.test(text)) {
    issues.push({ code: "emoji", detail: "contains an emoji" });
  }

  if (PREAMBLE_PATTERN.test(text)) {
    issues.push({ code: "preamble", detail: "starts with preamble or a label" });
  }

  if (text.includes("!")) {
    issues.push({ code: "exclamation", detail: "contains an exclamation mark" });
  }

  return { ok: issues.length === 0, issues };
}

export function collectLineStyleIssues(
  items: ReadonlyArray<{ text: string }>,
): LineStyleIssue[] {
  const seen = new Set<string>();
  const issues: LineStyleIssue[] = [];
  for (const item of items) {
    for (const issue of inspectLineStyle(item.text).issues) {
      const key = `${issue.code}:${issue.detail}`;
      if (seen.has(key)) continue;
      seen.add(key);
      issues.push(issue);
    }
  }
  return issues;
}

export function styleRetryMessage(issues: readonly LineStyleIssue[]): string {
  const details = issues.length > 0 ? issues.map((issue) => `- ${issue.detail}`).join("\n") : "- style check failed";
  return `Editing gate: the previous draft broke the house style:
${details}

Rewrite the whole set once. Every line must be at most ${LINE_WORD_LIMIT} words, with zero preamble, hashtags, emojis or exclamation marks. Never use these props or buzzwords: ${BANNED_PROPS.join(", ")}. Never use the "like a ... trying to ..." template. Rotate across the four permitted formats and return only the finished lines in the text fields.`;
}

export const JOKE_FORMATS = [
  {
    id: "deadpan-verdict",
    label: "Two-sentence deadpan verdict",
    guide: "State the fact in one plain sentence, then land a flat verdict in a second sentence.",
  },
  {
    id: "spec-pair",
    label: "Mismatched technical spec pair",
    guide:
      "Use two short technical or spec-like phrases with one absurd mismatch; keep the format tight and mechanical.",
  },
  {
    id: "dry-understatement",
    label: "Dry understatement",
    guide: "Say less than the situation deserves, with no exclamation marks and no raised voice.",
  },
  {
    id: "mechanical-comparison",
    label: "Concrete mechanical comparison",
    guide:
      "Make a real physical mechanism, component, or workshop object do the work of the comparison.",
  },
] as const;

export type JokeFormat = (typeof JOKE_FORMATS)[number];

function variationSeed(variation: string): number {
  let seed = 0;
  for (const char of variation) {
    seed = (seed * 31 + char.codePointAt(0)!) >>> 0;
  }
  return seed;
}

/** Rotate the four formats deterministically for a request so runs vary. */
export function rotateJokeFormats(variation: string): JokeFormat[] {
  const start = variationSeed(variation) % JOKE_FORMATS.length;
  return [
    ...JOKE_FORMATS.slice(start),
    ...JOKE_FORMATS.slice(0, start),
  ];
}

export function formatStyleSheet(variation: string): string {
  const rotation = rotateJokeFormats(variation);
  const formatLines = rotation
    .map((format, index) => `${index + 1}. ${format.label}: ${format.guide}`)
    .join("\n");

  return `STYLE SHEET — BRITISH MOTORING PAMPHLET
Write like a dry, human-edited British motoring pamphlet: plain nouns, workshop specifics, understatement, and no marketing gloss.

Permitted formats (rotate through them in this order across the candidates; start with format 1):
${formatLines}

Hard limits for every line:
- Maximum ${LINE_WORD_LIMIT} words.
- Zero preamble, labels, quotation marks, hashtags, emojis, or exclamation marks.
- No "like a ... trying to ..." construction.
- Never use these props or buzzwords: ${BANNED_PROPS.join(", ")}.
- No setup paragraph and no explanation inside the line; the text field is only the finished line.`;
}
