import type { AgentStatus, ComparisonResult } from "@/lib/agent/types";
import {
  COMPARISON_KINDS,
  CONTEXT_IDS,
  EFFECT_IDS,
  GENERATION_SOURCES,
  LENGTH_IDS,
  TONE_IDS,
  type ComparisonKind,
  type Context,
  type Effect,
  type ExpressionLength,
  type GenerationSource,
  type Tone,
} from "@/lib/domain/options";
import { truncate } from "@/lib/text";

const HISTORY_KEY = "sideways.history.v1";
export const HISTORY_LIMIT = 50;

export interface HistoryComparison {
  id: string;
  text: string;
  kind: ComparisonKind;
  source: GenerationSource;
  explanation: string;
}

export interface HistoryEntry {
  id: string;
  thought: string;
  tone: Tone;
  context: Context;
  effect: Effect;
  length: ExpressionLength;
  primary: HistoryComparison;
  alternatives: HistoryComparison[];
  rationale: string;
  status: AgentStatus;
  summary: string;
  createdAt: number;
}

export function makeHistoryEntry(input: {
  thought: string;
  tone: Tone;
  context: Context;
  effect: Effect;
  length: ExpressionLength;
  status: AgentStatus;
  summary: string;
  comparisons: ComparisonResult[];
}): HistoryEntry | null {
  const [primary, ...alternatives] = input.comparisons;
  if (!primary) return null;

  return {
    id: createHistoryId(),
    thought: input.thought,
    tone: input.tone,
    context: input.context,
    effect: input.effect,
    length: input.length,
    status: input.status,
    summary: input.summary,
    primary: toHistoryComparison(primary),
    alternatives: alternatives.map(toHistoryComparison),
    rationale: primary.explanation.trim(),
    createdAt: Date.now(),
  };
}

export function comparisonFromHistory(comparison: HistoryComparison): ComparisonResult {
  return {
    id: comparison.id,
    text: comparison.text,
    kind: comparison.kind,
    source: comparison.source,
    explanation: comparison.explanation,
    scores: null,
    weightedScore: null,
    sourceExpression: null,
    origin: null,
  };
}

export function loadHistory(): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const entries: HistoryEntry[] = [];
    for (const value of parsed) {
      const entry = parseHistoryEntry(value);
      if (entry) entries.push(entry);
      if (entries.length >= HISTORY_LIMIT) break;
    }
    return entries;
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(entries.slice(0, HISTORY_LIMIT)),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearHistoryStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

export function historyTitle(thought: string): string {
  const cleaned = thought
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?]+$/, "");
  return truncate(cleaned || "Untitled thought", 52);
}

export function relativeTime(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1_000));
  if (seconds < 45) return "just now";

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function toHistoryComparison(comparison: ComparisonResult): HistoryComparison {
  return {
    id: comparison.id,
    text: comparison.text,
    kind: comparison.kind,
    source: comparison.source,
    explanation: comparison.explanation.trim(),
  };
}

function createHistoryId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseHistoryEntry(value: unknown): HistoryEntry | null {
  if (!isRecord(value)) return null;

  const primary = parseComparison(value.primary);
  if (!primary) return null;

  if (!Array.isArray(value.alternatives)) return null;
  const alternatives: HistoryComparison[] = [];
  for (const alternative of value.alternatives) {
    const parsed = parseComparison(alternative);
    if (!parsed) return null;
    alternatives.push(parsed);
  }

  if (
    typeof value.id !== "string" ||
    typeof value.thought !== "string" ||
    !value.thought.trim() ||
    !isTone(value.tone) ||
    !isContext(value.context) ||
    !isEffect(value.effect) ||
    !isLength(value.length) ||
    typeof value.rationale !== "string" ||
    typeof value.summary !== "string" ||
    !isStatus(value.status) ||
    typeof value.createdAt !== "number" ||
    !Number.isFinite(value.createdAt)
  ) {
    return null;
  }

  return {
    id: value.id,
    thought: value.thought,
    tone: value.tone,
    context: value.context,
    effect: value.effect,
    length: value.length,
    primary,
    alternatives,
    rationale: value.rationale,
    status: value.status,
    summary: value.summary,
    createdAt: value.createdAt,
  };
}

function parseComparison(value: unknown): HistoryComparison | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.text !== "string" ||
    !value.text.trim() ||
    !isComparisonKind(value.kind) ||
    !isGenerationSource(value.source) ||
    typeof value.explanation !== "string"
  ) {
    return null;
  }

  return {
    id: value.id,
    text: value.text,
    kind: value.kind,
    source: value.source,
    explanation: value.explanation,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTone(value: unknown): value is Tone {
  return typeof value === "string" && (TONE_IDS as readonly string[]).includes(value);
}

function isContext(value: unknown): value is Context {
  return typeof value === "string" && (CONTEXT_IDS as readonly string[]).includes(value);
}

function isEffect(value: unknown): value is Effect {
  return typeof value === "string" && (EFFECT_IDS as readonly string[]).includes(value);
}

function isLength(value: unknown): value is ExpressionLength {
  return typeof value === "string" && (LENGTH_IDS as readonly string[]).includes(value);
}

function isComparisonKind(value: unknown): value is ComparisonKind {
  return (
    typeof value === "string" &&
    (COMPARISON_KINDS as readonly string[]).includes(value)
  );
}

function isGenerationSource(value: unknown): value is GenerationSource {
  return (
    typeof value === "string" &&
    (GENERATION_SOURCES as readonly string[]).includes(value)
  );
}

function isStatus(value: unknown): value is AgentStatus {
  return value === "ok" || value === "partial" || value === "clarification";
}
