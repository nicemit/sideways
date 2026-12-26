const MIN_CLEAN_LENGTH = 6;

const QUALITY_LABELS = new Set([
  "good",
  "great",
  "fine",
  "okay",
  "ok",
  "strong",
  "weak",
  "solid",
  "sharp",
  "precise",
  "specific",
  "vivid",
  "fresh",
  "witty",
  "punchy",
  "subtle",
  "accurate",
  "tight",
  "clean",
  "elegant",
  "surprising",
  "clever",
  "funny",
  "distinct",
  "original",
  "natural",
  "short",
  "long",
  "niche",
  "safe",
  "keep",
  "reject",
  "refine",
  "on brief",
  "off brief",
]);

const INTERNAL_FIELD_PATTERN =
  /\b(?:change ?note|revision ?hint|creative ?rationale|editor(?:'s)? note)\s*[:\-]/i;

const HARD_LEAK_PATTERNS: RegExp[] = [
  /\b\d+\s*(?:words?|characters?|chars?|tokens?)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:\/\s*10|out of 10)\b/i,
  /\b(?:score|scored|rating|rated)\b[^.!?]{0,28}\d/i,
  /\b(?:candidate id|candidate pool|word count|verdict|revision hint)\b/i,
  /\b(?:evaluation|rationale|criteria|editor(?:'s)? note|change ?note|revision ?hint|explanation|creative ?rationale)\s*[:\-]/i,
  /\b(?:on|off)[- ]brief\b/i,
  /\bthis (?:line|one|version) (?:is|feels|works)\b/i,
  /\b(?:good|great|nice|strong|solid) (?:line|one)\b/i,
  /\b(?:could|should) be (?:sharper|tighter|funnier|clearer|shorter|longer|stronger)\b/i,
];

const SOFT_META_PATTERNS: RegExp[] = [
  /\b(?:maybe|perhaps|a bit|slightly|kind of|sort of)\s+(?:too\s+)?(?:niche|safe|obscure|wordy|long|short|clever)\b/i,
  /\b(?:maybe|perhaps) (?:not )?(?:the )?(?:best|strongest|funniest|cleanest)\b/i,
];

function wordCount(sentence: string): number {
  return sentence.trim().split(/\s+/).filter(Boolean).length;
}

function normalizedLabel(sentence: string): string {
  return sentence
    .toLowerCase()
    .replace(/[.!?,;:"'“”‘’()[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isQualityLabel(sentence: string): boolean {
  return QUALITY_LABELS.has(normalizedLabel(sentence)) && wordCount(sentence) <= 4;
}

function hasHardLeak(sentence: string): boolean {
  return HARD_LEAK_PATTERNS.some((pattern) => pattern.test(sentence));
}

function isMetaSentence(sentence: string): boolean {
  if (isQualityLabel(sentence) || hasHardLeak(sentence)) return true;
  // Soft signals only count in short tail fragments; a legitimate long-form
  // metaphor can contain "maybe too niche" without becoming evaluator output.
  return wordCount(sentence) <= 8 && SOFT_META_PATTERNS.some((pattern) => pattern.test(sentence));
}

function splitSentences(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
    return [...segmenter.segment(text)]
      .map((segment) => segment.segment.trim())
      .filter(Boolean);
  }
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export interface SanitizedComparisonText {
  text: string;
  leaked: boolean;
  safe: boolean;
  removed: string;
}

/**
 * Remove a trailing evaluator/finalizer self-review from a candidate line.
 *
 * This intentionally only removes a recognizable commentary suffix. It does
 * not truncate a line just because it is long, and it leaves clean text
 * untouched. Unsafe cleanups return safe=false so the caller can reject the
 * candidate instead of returning a broken fragment.
 */
export function sanitizeComparisonText(raw: string): SanitizedComparisonText {
  const text = raw.trim();
  if (!text) {
    return { text: "", leaked: false, safe: false, removed: "" };
  }

  // Internal field labels can follow a complete sentence with lowercase
  // camelCase, which sentence segmentation may not split on. Cut the field
  // and everything after it before the normal sentence-tail pass.
  const field = INTERNAL_FIELD_PATTERN.exec(text);
  if (field && field.index > 0) {
    const clean = text.slice(0, field.index).trim();
    const removed = text.slice(field.index).trim();
    const safe = clean.length >= MIN_CLEAN_LENGTH;
    return {
      text: safe ? clean : "",
      leaked: true,
      safe,
      removed,
    };
  }

  const sentences = splitSentences(text);
  if (sentences.length < 2) {
    return { text, leaked: false, safe: true, removed: "" };
  }

  let cutStart = sentences.length;
  let metaSeen = 0;

  for (let index = sentences.length - 1; index >= 0; index -= 1) {
    const sentence = sentences[index]!;
    if (isMetaSentence(sentence)) {
      metaSeen += 1;
      cutStart = index;
      continue;
    }

    // A short topic/fragment sentence placed after the actual comparison can
    // also be part of the commentary ("Timing and pastry. Good. Distinct.").
    // Only absorb it when it directly follows a substantial line and a real
    // meta tail is already established.
    if (
      metaSeen >= 2 &&
      cutStart < sentences.length &&
      wordCount(sentence) <= 8 &&
      index > 0 &&
      wordCount(sentences[index - 1]!) > 8
    ) {
      cutStart = index;
      continue;
    }

    break;
  }

  if (cutStart >= sentences.length) {
    return { text, leaked: false, safe: true, removed: "" };
  }

  const clean = sentences.slice(0, cutStart).join(" ").trim();
  const removed = sentences.slice(cutStart).join(" ").trim();
  const safe = clean.length >= MIN_CLEAN_LENGTH;
  return {
    text: safe ? clean : "",
    leaked: true,
    safe,
    removed,
  };
}


