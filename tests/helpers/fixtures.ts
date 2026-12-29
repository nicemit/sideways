import { parseCandidateIdsFromEvaluator, parseCandidateIdsFromFinalizer } from "@/tests/helpers/fakes";
import type { JsonRequest } from "@/lib/model/types";

export function intentFixture(overrides: Record<string, unknown> = {}) {
  return {
    summary: "A capable worker is overlooked because their labor is invisible.",
    subject: "an overlooked hard worker",
    literalMeaning: "Someone works hard but is passed over for promotion.",
    desiredEffect: "Make the reader laugh at the unfairness, then wince.",
    emotionalCore: "Resentment under a polished professional surface.",
    toneGuidance: "Dry, dark, understated. Let the injustice be the punchline.",
    themes: ["unrecognized labor", "promotion", "burnout"],
    searchQueries: ["unrecognized work", "office invisibility"],
    avoidCliches: ["unsung hero", "cog in a machine"],
    clarificationNeeded: false,
    clarificationQuestion: "",
    ...overrides,
  };
}

export function anglesFixture(count = 3) {
  const domains = ["deep-sea biology", "municipal permits", "competitive pastry", "amateur radio", "glacier science"];
  return {
    angles: Array.from({ length: count }, (_, index) => ({
      domain: domains[index % domains.length]!,
      vehicle: `a ${domains[index % domains.length]} process`,
      rationale: "It makes invisible maintenance visible.",
      exampleSetup: "Compare the worker to a patient, thankless system.",
    })),
  };
}

export function candidatesFixture(
  items: Array<{
    text: string;
    kind?: "simile" | "metaphor" | "analogy" | "one-liner";
    explanation?: string;
    source?: "generated" | "adapted";
    sourceExpressionId?: string;
    angle?: string;
  }>,
  options: { winnerIndex?: number } = {},
) {
  const slots = ["household", "mechanical", "blunt"] as const;
  const fallback =
    items[0]?.text ?? "The drawer catches on the same screw every time. You push it harder. It wins.";
  const winnerIndex = options.winnerIndex ?? 0;
  const winner = items[winnerIndex] ?? items[0];
  return {
    drafts: slots.map((slot, index) => ({
      slot,
      text: items[index]?.text ?? fallback,
    })),
    rejected: [],
    winnerIndex,
    kind: winner?.kind ?? "one-liner",
    explanation: winner?.explanation ?? "It makes the point with a concrete image.",
    source: winner?.source ?? "generated",
    sourceExpressionId: winner?.sourceExpressionId ?? "",
    angle: winner?.angle ?? "",
  };
}

export function refinementsFixture(
  items: Array<{
    text: string;
    sourceCandidateId: string;
    kind?: "simile" | "metaphor" | "analogy" | "one-liner";
    explanation?: string;
    source?: "generated" | "adapted";
    sourceExpressionId?: string;
    changeNote?: string;
  }>,
) {
  return {
    refinements: items.map((item) => ({
      text: item.text,
      kind: item.kind ?? "metaphor",
      explanation: item.explanation ?? "A sharper version of the original.",
      source: item.source ?? "generated",
      sourceExpressionId: item.sourceExpressionId ?? "",
      angle: "",
      sourceCandidateId: item.sourceCandidateId,
      changeNote: item.changeNote ?? "Tightened the image.",
    })),
  };
}

export function evaluationsFixture(
  ids: string[],
  scores: Record<string, { relevance?: number; originality?: number; humor?: number; toneFit?: number; naturalness?: number; overall?: number; verdict?: "keep" | "refine" | "reject" }> = {},
) {
  return {
    evaluations: ids.map((candidateId, index) => {
      const custom = scores[candidateId] ?? {};
      return {
        candidateId,
        relevance: custom.relevance ?? 8,
        originality: custom.originality ?? 8 - index * 0.3,
        humor: custom.humor ?? 8,
        toneFit: custom.toneFit ?? 8,
        naturalness: custom.naturalness ?? 8,
        overall: custom.overall ?? 8,
        verdict: custom.verdict ?? "keep",
        rationale: "Specific, surprising, and on brief.",
        revisionHint: "",
      };
    }),
  };
}

export function evaluationsFromPrompt(request: JsonRequest<unknown>, overrides = {}) {
  const prompt = lastUserMessage(request);
  const ids = parseCandidateIdsFromEvaluator(prompt);
  return evaluationsFixture(ids, overrides);
}

export function finalizationFromPrompt(
  request: JsonRequest<unknown>,
  options: { count?: number; summary?: string; status?: "ok" | "clarification" } = {},
) {
  const prompt = lastUserMessage(request);
  const ids = parseCandidateIdsFromFinalizer(prompt);
  const count = options.count ?? Math.min(3, ids.length);
  return {
    status: options.status ?? "ok",
    summary: options.summary ?? "Three ways to make the same invisible problem visible.",
    clarificationQuestion: "",
    selections: ids.slice(0, count).map((candidateId) => ({
      candidateId,
      explanation: "It turns the brief's quiet resentment into a concrete image.",
    })),
  };
}

export function lastUserMessage(request: JsonRequest<unknown>): string {
  const messages = [...request.messages].reverse();
  return messages.find((message) => message.role === "user")?.content ?? "";
}
