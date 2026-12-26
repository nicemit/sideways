import type { Effect } from "@/lib/domain/options";
import type { EvaluationScores } from "@/lib/agent/types";
import { clamp } from "@/lib/text";

interface ScoreWeights {
  relevance: number;
  originality: number;
  humor: number;
  toneFit: number;
  naturalness: number;
}

const BASE_WEIGHTS: ScoreWeights = {
  relevance: 0.24,
  originality: 0.27,
  humor: 0.2,
  toneFit: 0.14,
  naturalness: 0.15,
};

const EFFECT_WEIGHTS: Record<Effect, ScoreWeights> = {
  laugh: { relevance: 0.2, originality: 0.24, humor: 0.3, toneFit: 0.12, naturalness: 0.14 },
  roast: { relevance: 0.2, originality: 0.24, humor: 0.3, toneFit: 0.12, naturalness: 0.14 },
  think: { relevance: 0.25, originality: 0.3, humor: 0.08, toneFit: 0.16, naturalness: 0.21 },
  impress: { relevance: 0.25, originality: 0.3, humor: 0.08, toneFit: 0.16, naturalness: 0.21 },
  picture: { relevance: 0.23, originality: 0.27, humor: 0.1, toneFit: 0.15, naturalness: 0.25 },
  persuade: { relevance: 0.29, originality: 0.24, humor: 0.08, toneFit: 0.18, naturalness: 0.21 },
};

export function weightsForEffect(effect: Effect): ScoreWeights {
  return EFFECT_WEIGHTS[effect] ?? BASE_WEIGHTS;
}

/**
 * Blends the dimension scores with the model's holistic score, then applies a
 * deterministic repetition penalty. This prevents the same evaluator from
 * contradicting its own dimension scores and keeps near-duplicates down.
 */
export function computeWeightedScore(
  scores: EvaluationScores,
  effect: Effect,
  repetitionScore = 0,
): number {
  const weights = weightsForEffect(effect);
  const weightedAverage =
    scores.relevance * weights.relevance +
    scores.originality * weights.originality +
    scores.humor * weights.humor +
    scores.toneFit * weights.toneFit +
    scores.naturalness * weights.naturalness;
  const base = weightedAverage * 0.78 + scores.overall * 0.22;
  const penalty = repetitionScore <= 0.65 ? 0 : ((repetitionScore - 0.65) / 0.35) * 3;
  return Number(clamp(base - penalty, 0, 10).toFixed(1));
}

export function downgradeVerdict(
  verdict: "keep" | "refine" | "reject",
  repetitionScore: number,
): "keep" | "refine" | "reject" {
  if (repetitionScore >= 0.9) return "reject";
  if (repetitionScore >= 0.8 && verdict === "keep") return "refine";
  return verdict;
}
