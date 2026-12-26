const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "but",
  "by",
  "for",
  "from",
  "he",
  "her",
  "his",
  "i",
  "in",
  "is",
  "it",
  "its",
  "like",
  "me",
  "my",
  "of",
  "on",
  "or",
  "she",
  "that",
  "the",
  "their",
  "them",
  "they",
  "this",
  "to",
  "was",
  "were",
  "with",
  "you",
  "your",
]);

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^a-z0-9'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(text: string): string[] {
  return normalizeText(text).split(/[\s-]+/).filter(Boolean);
}

export function contentTokens(text: string): Set<string> {
  return new Set(tokens(text).filter((token) => token.length > 2 && !STOP_WORDS.has(token)));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const value of a) if (b.has(value)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function ngrams(items: string[], size: number, charLevel = false): Set<string> {
  const grams = new Set<string>();
  if (charLevel) {
    const compact = items.join(" ");
    for (let i = 0; i <= compact.length - size; i += 1) grams.add(compact.slice(i, i + size));
    return grams;
  }
  for (let i = 0; i <= items.length - size; i += 1) grams.add(items.slice(i, i + size).join(" "));
  return grams;
}

/**
 * A cheap, deterministic similarity heuristic used to catch repetition and
 * near-duplicate generated candidates. It intentionally favors recall over
 * perfect linguistic judgment; the evaluator still judges quality.
 */
export function textSimilarity(a: string, b: string): number {
  const tokenA = contentTokens(a);
  const tokenB = contentTokens(b);
  const tokenScore = jaccard(tokenA, tokenB);
  const wordBigrams = jaccard(ngrams(tokens(a), 2), ngrams(tokens(b), 2));
  const charTrigrams = jaccard(ngrams(tokens(a), 4, true), ngrams(tokens(b), 4, true));
  return Math.max(tokenScore, 0.65 * wordBigrams + 0.35 * charTrigrams);
}

export function isNearDuplicate(a: string, b: string, threshold = 0.72): boolean {
  if (normalizeText(a) === normalizeText(b)) return true;
  return textSimilarity(a, b) >= threshold;
}

export function findMostSimilar(text: string, others: string[]): { text: string; score: number } | null {
  let best: { text: string; score: number } | null = null;
  for (const other of others) {
    const score = textSimilarity(text, other);
    if (!best || score > best.score) best = { text: other, score };
  }
  return best;
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function slugify(value: string): string {
  return normalizeText(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function countWords(text: string): number {
  return tokens(text).length;
}
