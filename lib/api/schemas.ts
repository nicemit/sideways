import { CONTEXT_IDS, EFFECT_IDS, LENGTH_IDS, TONE_IDS } from "@/lib/domain/options";
import { z } from "zod";

export const MAX_IDEA_LENGTH = 600;
export const MIN_IDEA_LENGTH = 8;
export const MAX_AVOID_ITEMS = 20;

export const generateRequestSchema = z.object({
  idea: z
    .string()
    .trim()
    .min(MIN_IDEA_LENGTH, `Describe what you want to say in at least ${MIN_IDEA_LENGTH} characters.`)
    .max(MAX_IDEA_LENGTH, `Keep the brief under ${MAX_IDEA_LENGTH} characters.`),
  tone: z.enum(TONE_IDS),
  context: z.enum(CONTEXT_IDS),
  effect: z.enum(EFFECT_IDS),
  length: z.enum(LENGTH_IDS).default("balanced"),
  /** Previous results to avoid on regeneration. */
  avoid: z
    .array(z.string().trim().min(1).max(400))
    .max(MAX_AVOID_ITEMS)
    .optional()
    .default([]),
  /** Client-generated variation token; keeps regenerations feeling different. */
  variation: z.string().trim().max(64).optional(),
});

export type GenerateRequest = z.infer<typeof generateRequestSchema>;

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  checks: z.object({
    database: z.object({ ok: z.boolean(), latencyMs: z.number().nullable(), error: z.string().optional() }),
    openrouter: z.object({ configured: z.boolean(), model: z.string() }),
  }),
  timestamp: z.string(),
});
