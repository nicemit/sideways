import { computeWeightedScore, downgradeVerdict } from "@/lib/agent/evaluation";
import { buildEvaluationMessages } from "@/lib/agent/prompts";
import { evaluateCandidatesArgsSchema, evaluationDraftSchema, toJsonSchema } from "@/lib/agent/schemas";
import type { AgentTool, Candidate, Evaluation, EvaluationScores } from "@/lib/agent/types";
import { clamp, textSimilarity, truncate } from "@/lib/text";
import { z } from "zod";

type EvaluationOutput = z.infer<typeof evaluationDraftSchema>;

function integerScore(value: number): number {
  return Math.round(clamp(value, 0, 10));
}

function latestRepetition(
  candidate: Candidate,
  allCandidates: Candidate[],
  avoid: string[],
): { similarTo: string; score: number } | null {
  let best: { similarTo: string; score: number } | null = null;
  for (const other of allCandidates) {
    if (other.id === candidate.id) continue;
    const score = textSimilarity(candidate.text, other.text);
    if (!best || score > best.score) best = { similarTo: other.text, score };
  }
  for (const avoided of avoid) {
    const score = textSimilarity(candidate.text, avoided);
    if (!best || score > best.score) best = { similarTo: avoided, score };
  }
  if (!best || best.score < 0.65) return null;
  return best;
}

export const evaluateCandidatesTool: AgentTool = {
  name: "evaluate_candidates",
  description:
    "Evaluate candidates for relevance, originality, humor, tone fit, and naturalness. Returns integer scores, a weighted ranking, verdicts, editorial notes, and deterministic near-duplicate warnings. Call this on the strongest pool before finalizing.",
  parameters: evaluateCandidatesArgsSchema,
  async execute(rawArgs, ctx) {
    const args = evaluateCandidatesArgsSchema.parse(rawArgs);
    const uniqueIds = [...new Set(args.candidateIds)];
    const candidates = uniqueIds
      .map((id) => ctx.state.candidates.get(id))
      .filter((candidate): candidate is Candidate => Boolean(candidate));

    if (candidates.length !== uniqueIds.length) {
      const missing = uniqueIds.filter((id) => !ctx.state.candidates.has(id));
      return {
        ok: false,
        summary: "Some candidate ids do not exist.",
        error: {
          code: "UNKNOWN_CANDIDATE_ID",
          message: `Unknown candidate ids: ${missing.join(", ")}. Use ids returned by generate_candidates, search_expressions, or refine_candidates.`,
        },
        data: { availableCandidateIds: [...ctx.state.candidates.keys()] },
      };
    }

    const output = await ctx.completeJson<EvaluationOutput>({
      schemaName: "candidate_evaluations",
      schema: evaluationDraftSchema,
      schemaJson: toJsonSchema(evaluationDraftSchema),
      messages: buildEvaluationMessages({
        request: ctx.state.request,
        intent: ctx.state.intent,
        candidates,
      }),
      temperature: 0.2,
      maxTokens: 6_000,
    });

    const byId = new Map<string, EvaluationOutput["evaluations"][number]>();
    for (const evaluation of output.evaluations) {
      if (ctx.state.candidates.has(evaluation.candidateId) && !byId.has(evaluation.candidateId)) {
        byId.set(evaluation.candidateId, evaluation);
      }
    }
    if (byId.size === 0) {
      return {
        ok: false,
        summary: "The evaluator returned no usable candidate ids.",
        error: {
          code: "NO_VALID_EVALUATIONS",
          message: "Re-call evaluate_candidates with ids from the current candidate pool.",
        },
      };
    }

    const allCandidates = [...ctx.state.candidates.values()];
    const evaluations: Evaluation[] = [];
    for (const candidate of candidates) {
      const draft = byId.get(candidate.id);
      if (!draft) continue;
      const scores: EvaluationScores = {
        relevance: integerScore(draft.relevance),
        originality: integerScore(draft.originality),
        humor: integerScore(draft.humor),
        toneFit: integerScore(draft.toneFit),
        naturalness: integerScore(draft.naturalness),
        overall: integerScore(draft.overall),
      };
      const repetition = latestRepetition(candidate, allCandidates, ctx.state.request.avoid);
      const weightedScore = computeWeightedScore(scores, ctx.state.request.effect, repetition?.score ?? 0);
      const verdict = downgradeVerdict(draft.verdict, repetition?.score ?? 0);
      const evaluation: Evaluation = {
        candidateId: candidate.id,
        scores,
        weightedScore,
        verdict,
        rationale: draft.rationale || "No rationale supplied.",
        revisionHint: draft.revisionHint,
        repetition,
        evaluatedAt: Date.now(),
      };
      ctx.state.evaluations.set(candidate.id, evaluation);
      evaluations.push(evaluation);
    }

    evaluations.sort((a, b) => b.weightedScore - a.weightedScore);
    const keep = evaluations.filter((evaluation) => evaluation.verdict === "keep").length;
    const refine = evaluations.filter((evaluation) => evaluation.verdict === "refine").length;
    const reject = evaluations.filter((evaluation) => evaluation.verdict === "reject").length;
    const duplicates = evaluations.filter((evaluation) => evaluation.repetition).length;
    const missing = candidates.length - evaluations.length;

    return {
      ok: true,
      summary: `Evaluated ${evaluations.length} candidate${evaluations.length === 1 ? "" : "s"}: ${keep} keep, ${refine} refine, ${reject} reject${duplicates > 0 ? `, ${duplicates} flagged for repetition` : ""}.`,
      data: {
        ranking: evaluations.map((evaluation) => ({
          candidateId: evaluation.candidateId,
          text: truncate(ctx.state.candidates.get(evaluation.candidateId)?.text ?? "", 180),
          weightedScore: evaluation.weightedScore,
          scores: evaluation.scores,
          verdict: evaluation.verdict,
          rationale: evaluation.rationale,
          revisionHint: evaluation.revisionHint,
          repetition: evaluation.repetition
            ? { similarTo: truncate(evaluation.repetition.similarTo, 140), score: Number(evaluation.repetition.score.toFixed(2)) }
            : null,
        })),
        ...(missing > 0
          ? { note: `${missing} candidate(s) were not evaluated. Call evaluate_candidates again for ids you still need.` }
          : {}),
      },
      meta: {
        evaluated: evaluations.length,
        keep,
        refine,
        reject,
        duplicates,
        missing,
      },
    };
  },
};
