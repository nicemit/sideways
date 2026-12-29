import type { AgentState, Candidate } from "@/lib/agent/types";
import { sanitizeComparisonText } from "@/lib/agent/commentary";
import { inspectLineStyle, type LineStyleCode } from "@/lib/agent/style";
import type { ComparisonKind, GenerationSource } from "@/lib/domain/options";
import type { RetrievedExpression } from "@/lib/retrieval/types";
import { isNearDuplicate, normalizeText, truncate } from "@/lib/text";

export const MAX_CANDIDATES = 36;
export const MAX_RETRIEVED_CANDIDATES = 4;

export interface CandidateDraftLike {
  text: string;
  kind: ComparisonKind;
  explanation: string;
  source: "generated" | "adapted";
  sourceExpressionId: string;
  angle?: string;
  changeNote?: string;
}

export interface CandidateRejection {
  text: string;
  reason:
    | "too_short"
    | "too_long"
    | "duplicate"
    | "avoided"
    | "capacity"
    | "leaked_commentary"
    | LineStyleCode;
}

export interface RegisterResult {
  candidate: Candidate | null;
  rejection: CandidateRejection | null;
}

export function cleanCandidateText(raw: string): string {
  let text = raw
    .replace(/\r?\n+/g, " ")
    .replace(/\*\*|__|`/g, "")
    .replace(/^[\s>*#-]+/, "")
    .replace(/^\d+[.)]\s*/, "")
    .replace(/^(simile|metaphor|analogy|one[- ]liner)\s*[:\-–]\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
  for (let i = 0; i < 2; i += 1) {
    const first = text[0];
    const last = text[text.length - 1];
    if ((first === '"' && last === '"') || (first === "“" && last === "”") || (first === "'" && last === "'")) {
      text = text.slice(1, -1).trim();
    }
  }
  return text;
}

function fallbackExplanation(source: RetrievedExpression | null): string {
  return source
    ? "A library line chosen for its fit with this brief."
    : "A new comparison written for this brief.";
}

export function registerCandidate(input: {
  state: AgentState;
  draft: CandidateDraftLike;
  newId: (prefix: string) => string;
  now?: number;
  refinementOf?: string | null;
}): RegisterResult {
  const { state, draft } = input;
  const rawText = cleanCandidateText(draft.text);
  const sanitized = sanitizeComparisonText(rawText);
  if (sanitized.leaked && !sanitized.safe) {
    return {
      candidate: null,
      rejection: { text: rawText, reason: "leaked_commentary" },
    };
  }
  const text = sanitized.text;
  const now = input.now ?? Date.now();

  if (text.length < 6) {
    return { candidate: null, rejection: { text, reason: "too_short" } };
  }
  if (text.length > 600) {
    return { candidate: null, rejection: { text, reason: "too_long" } };
  }
  const style = inspectLineStyle(text);
  if (!style.ok) {
    return {
      candidate: null,
      rejection: { text, reason: style.issues[0]!.code },
    };
  }
  if (state.candidates.size >= MAX_CANDIDATES) {
    return { candidate: null, rejection: { text, reason: "capacity" } };
  }

  for (const existing of state.candidates.values()) {
    // A refinement is expected to resemble its source. It still must be
    // distinct from every other line in the pool.
    if (input.refinementOf && existing.id === input.refinementOf) continue;
    if (isNearDuplicate(text, existing.text, 0.72)) {
      return { candidate: null, rejection: { text, reason: "duplicate" } };
    }
  }
  for (const avoided of state.request.avoid) {
    if (isNearDuplicate(text, avoided, 0.75)) {
      return { candidate: null, rejection: { text, reason: "avoided" } };
    }
  }

  const requestedSourceId = draft.sourceExpressionId.trim();
  let source: GenerationSource = draft.source;
  let sourceExpression: Candidate["sourceExpression"] = null;
  if (draft.source === "adapted" && requestedSourceId) {
    const reference = state.retrieved.get(requestedSourceId);
    if (reference) {
      sourceExpression = {
        id: reference.id,
        text: reference.text,
        attribution: reference.attribution,
        origin: reference.origin,
      };
    } else {
      source = "generated";
      state.warnings.push("A library reference could not be matched, so one line was treated as original.");
    }
  } else if (draft.source === "adapted" && !requestedSourceId) {
    source = "generated";
  }

  const candidate: Candidate = {
    id: input.newId("cand"),
    text,
    kind: draft.kind,
    explanation: draft.explanation?.trim() || fallbackExplanation(null),
    source,
    sourceExpressionId: sourceExpression?.id ?? null,
    sourceExpression,
    angle: draft.angle?.trim() || null,
    refinementOf: input.refinementOf ?? null,
    changeNote: draft.changeNote?.trim() || null,
    createdAt: now,
  };
  state.candidates.set(candidate.id, candidate);
  state.candidateOrder.push(candidate.id);
  return { candidate, rejection: null };
}

export function registerRetrievedCandidates(input: {
  state: AgentState;
  references: RetrievedExpression[];
  newId: (prefix: string) => string;
  maxToRegister?: number;
}): Array<{ candidateId: string; reference: RetrievedExpression }> {
  const { state, references } = input;
  const registered: Array<{ candidateId: string; reference: RetrievedExpression }> = [];
  const currentRetrieved = [...state.candidates.values()].filter(
    (candidate) => candidate.source === "retrieved",
  ).length;
  let slots = Math.min(
    input.maxToRegister ?? 2,
    Math.max(0, MAX_RETRIEVED_CANDIDATES - currentRetrieved),
  );

  for (const reference of references) {
    state.retrieved.set(reference.id, reference);
    const existing = [...state.candidates.values()].find(
      (candidate) => candidate.sourceExpressionId === reference.id,
    );
    if (existing) {
      registered.push({ candidateId: existing.id, reference });
      continue;
    }
    if (slots <= 0) continue;
    if (state.candidates.size >= MAX_CANDIDATES) break;
    const sanitized = sanitizeComparisonText(cleanCandidateText(reference.text));
    if (!sanitized.safe) continue;
    const text = sanitized.text;
    if (state.request.avoid.some((avoided) => isNearDuplicate(text, avoided, 0.75))) continue;
    if ([...state.candidates.values()].some((candidate) => isNearDuplicate(text, candidate.text, 0.78))) {
      continue;
    }
    const candidate: Candidate = {
      id: input.newId("lib"),
      text,
      kind: reference.kind,
      explanation: reference.usageNote ?? reference.meaning,
      source: "retrieved",
      sourceExpressionId: reference.id,
      sourceExpression: {
        id: reference.id,
        text,
        attribution: reference.attribution,
        origin: reference.origin,
      },
      angle: null,
      refinementOf: null,
      changeNote: null,
      createdAt: Date.now(),
    };
    state.candidates.set(candidate.id, candidate);
    state.candidateOrder.push(candidate.id);
    registered.push({ candidateId: candidate.id, reference });
    slots -= 1;
  }
  return registered;
}

export function candidateSummary(candidate: Candidate): string {
  return `${candidate.id}: "${truncate(candidate.text, 120)}"`;
}

export function isDuplicateOfList(text: string, list: string[], threshold = 0.75): boolean {
  return list.some((item) => isNearDuplicate(text, item, threshold));
}

export function canonicalText(text: string): string {
  return normalizeText(text);
}
