import { COMPARISON_KINDS, CONTEXT_IDS, EFFECT_IDS, TONE_IDS } from "@/lib/domain/options";
import { z } from "zod";

const compactString = (min: number, max: number) => z.string().trim().min(min).max(max);

export const intentAnalysisSchema = z.object({
  summary: compactString(8, 320),
  subject: compactString(2, 200),
  literalMeaning: compactString(5, 320),
  desiredEffect: compactString(3, 240),
  emotionalCore: compactString(3, 240),
  toneGuidance: compactString(5, 320),
  themes: z.array(compactString(2, 60)).min(1).max(6),
  searchQueries: z.array(compactString(2, 140)).min(1).max(3),
  avoidCliches: z.array(compactString(2, 120)).max(6),
  clarificationNeeded: z.boolean(),
  clarificationQuestion: z.string().trim().max(320).default(""),
});

export type IntentAnalysisOutput = z.infer<typeof intentAnalysisSchema>;

export const creativeAnglesSchema = z.object({
  angles: z
    .array(
      z.object({
        domain: compactString(2, 70),
        vehicle: compactString(2, 120),
        rationale: compactString(5, 320),
        exampleSetup: compactString(5, 320),
      }),
    )
    .min(1)
    .max(8),
});

export const candidateDraftSchema = z.object({
  text: compactString(1, 600).describe(
    "The finished comparison only. End at the final punctuation. Never include explanations, self-evaluation, scores, word counts, quality labels, critiques, or notes.",
  ),
  kind: z.enum(COMPARISON_KINDS),
  explanation: z
    .string()
    .trim()
    .max(600)
    .default("")
    .describe("A separate explanation for the UI. Never append this to text."),
  source: z.enum(["generated", "adapted"]),
  sourceExpressionId: z.string().trim().max(80).default(""),
  angle: z.string().trim().max(120).default(""),
});

export const generationDraftSchema = z.object({
  candidates: z.array(candidateDraftSchema).min(1).max(8),
});

export const draftSlotSchema = z.enum(["household", "mechanical", "blunt"]);

export const lineDraftSchema = z.object({
  slot: draftSlotSchema,
  text: compactString(1, 600).describe(
    "One rough drafted line for this slot only. The final winner must be under 26 words, plain text, with no colon-plus-one-word punchline, no rule-of-three list, no 'All X, no Y' slogan, no quotes around the whole line, and no explanation.",
  ),
});

export const draftAndPickSchema = z.object({
  drafts: z
    .array(lineDraftSchema)
    .length(3)
    .describe(
      "Exactly three drafts in order: 1 household/office/street object, 2 minor mechanical or repair annoyance, 3 blunt slightly lopsided observation with no metaphor.",
    ),
  rejected: z
    .array(
      z.object({
        text: compactString(1, 600),
        reason: compactString(2, 240),
      }),
    )
    .max(3)
    .default([])
    .describe("Drafts rejected for sounding symmetrical, slogan-shaped, or clever-for-its-own-sake."),
  winnerIndex: z
    .number()
    .int()
    .min(0)
    .max(2)
    .describe("Index of the single oddest, most believable draft to keep."),
  kind: z.enum(COMPARISON_KINDS).default("one-liner"),
  explanation: z
    .string()
    .trim()
    .max(600)
    .default("")
    .describe("A separate short explanation for the UI. Never put it inside the winning line."),
  source: z.enum(["generated", "adapted"]).default("generated"),
  sourceExpressionId: z.string().trim().max(80).default(""),
  angle: z.string().trim().max(120).default(""),
});

export const refinementDraftSchema = z.object({
  refinements: z
    .array(
      candidateDraftSchema.extend({
        sourceCandidateId: z.string().trim().max(80).default(""),
        changeNote: z
          .string()
          .trim()
          .max(240)
          .default("")
          .describe("Internal change note. Never append this to text."),
      }),
    )
    .min(1)
    .max(8),
});

export const evaluationDraftSchema = z.object({
  evaluations: z
    .array(
      z.object({
        candidateId: z.string().trim().min(1).max(80),
        relevance: z.number().min(0).max(10),
        originality: z.number().min(0).max(10),
        humor: z.number().min(0).max(10),
        toneFit: z.number().min(0).max(10),
        naturalness: z.number().min(0).max(10),
        overall: z.number().min(0).max(10),
        verdict: z.enum(["keep", "refine", "reject"]),
        rationale: z.string().trim().max(500).default(""),
        revisionHint: z.string().trim().max(500).default(""),
      }),
    )
    .min(1)
    .max(16),
});

export const finalizationSchema = z.object({
  status: z.enum(["ok", "clarification"]),
  summary: z.string().trim().min(10).max(1_200).default(""),
  clarificationQuestion: z.string().trim().max(500).default(""),
  selections: z
    .array(
      z.object({
        candidateId: z.string().trim().min(1).max(80),
        explanation: z
          .string()
          .trim()
          .min(5)
          .max(600)
          .default("")
          .describe("A separate user-facing explanation. Never prepend or append it to the comparison text."),
      }),
    )
    .min(0)
    .max(8),
});

export const analyzeIntentArgsSchema = z
  .object({
    emphasis: z.string().trim().max(200).default(""),
  })
  .strict();

export const searchExpressionsArgsSchema = z
  .object({
    query: compactString(2, 240),
    limit: z.number().int().min(1).max(8).default(6),
  })
  .strict();

export const exploreAnglesArgsSchema = z
  .object({
    direction: compactString(3, 240),
    count: z.number().int().min(3).max(6).default(5),
  })
  .strict();

export const generateCandidatesArgsSchema = z
  .object({
    count: z.number().int().min(3).max(6).default(5),
    focus: compactString(5, 400),
    angleIds: z.array(z.string().trim().min(1).max(64)).max(6).default([]),
    useRetrievedIds: z.array(z.string().trim().min(1).max(64)).max(8).default([]),
  })
  .strict();

export const evaluateCandidatesArgsSchema = z
  .object({
    candidateIds: z.array(z.string().trim().min(1).max(64)).min(1).max(12),
  })
  .strict();

export const refineCandidatesArgsSchema = z
  .object({
    candidateIds: z.array(z.string().trim().min(1).max(64)).min(1).max(3),
    instruction: compactString(5, 320),
    count: z.number().int().min(1).max(4).default(3),
  })
  .strict();

export type GenerateCandidatesArgs = z.infer<typeof generateCandidatesArgsSchema>;
export type SearchExpressionsArgs = z.infer<typeof searchExpressionsArgsSchema>;
export type ExploreAnglesArgs = z.infer<typeof exploreAnglesArgsSchema>;
export type EvaluateCandidatesArgs = z.infer<typeof evaluateCandidatesArgsSchema>;
export type RefineCandidatesArgs = z.infer<typeof refineCandidatesArgsSchema>;
export type AnalyzeIntentArgs = z.infer<typeof analyzeIntentArgsSchema>;

export const ALLOWED_TONES = TONE_IDS;
export const ALLOWED_CONTEXTS = CONTEXT_IDS;
export const ALLOWED_EFFECTS = EFFECT_IDS;

export function toJsonSchema(schema: z.ZodType<unknown>): Record<string, unknown> {
  const generated = z.toJSONSchema(schema, { target: "draft-7", io: "input" }) as Record<string, unknown>;
  delete generated.$schema;
  return generated;
}
