import { MAX_CANDIDATES, registerCandidate } from "@/lib/agent/candidates";
import { buildGenerationMessages } from "@/lib/agent/prompts";
import { generateCandidatesArgsSchema, generationDraftSchema, toJsonSchema } from "@/lib/agent/schemas";
import { collectLineStyleIssues, styleRetryMessage } from "@/lib/agent/style";
import type { AgentTool, CreativeAngle } from "@/lib/agent/types";
import type { ModelMessage } from "@/lib/model/types";
import type { RetrievedExpression } from "@/lib/retrieval/types";
import { z } from "zod";

type GenerationOutput = z.infer<typeof generationDraftSchema>;

export const generateCandidatesTool: AgentTool = {
  name: "generate_candidates",
  description:
    "Write new comparison candidates using the brief, intent, chosen angles, and optionally specific library references. Returns candidate ids, text, kind, provenance, and explanations. Every line is checked for duplication, leaked commentary, and the user's avoid list.",
  parameters: generateCandidatesArgsSchema,
  async execute(rawArgs, ctx) {
    const args = generateCandidatesArgsSchema.parse(rawArgs);

    const selectedAngles = args.angleIds.map((id) => ctx.state.angles.find((angle) => angle.id === id));
    const unknownAngles = args.angleIds.filter((_id, index) => !selectedAngles[index]);
    if (unknownAngles.length > 0) {
      return {
        ok: false,
        summary: "One or more angle ids do not exist.",
        error: {
          code: "UNKNOWN_ANGLE_ID",
          message: `Unknown angle ids: ${unknownAngles.join(", ")}. Use ids returned by explore_angles.`,
        },
      };
    }

    const resolvedReferenceIds = args.useRetrievedIds.map((id) => {
      if (ctx.state.retrieved.has(id)) return id;
      const candidate = ctx.state.candidates.get(id);
      return candidate?.sourceExpressionId ?? null;
    });
    const references = resolvedReferenceIds.map((id) => (id ? ctx.state.retrieved.get(id) : undefined));
    const unknownReferences = args.useRetrievedIds.filter((_id, index) => !references[index]);
    if (unknownReferences.length > 0) {
      return {
        ok: false,
        summary: "One or more library reference ids do not exist.",
        error: {
          code: "UNKNOWN_REFERENCE_ID",
          message: `Unknown library reference ids: ${unknownReferences.join(", ")}. Use referenceId values or library candidate ids returned by search_expressions.`,
        },
      };
    }

    const remainingCapacity = MAX_CANDIDATES - ctx.state.candidates.size;
    if (remainingCapacity <= 0) {
      return {
        ok: false,
        summary: "The candidate pool is full; evaluate or refine existing candidates instead.",
        error: { code: "CANDIDATE_CAPACITY", message: "Maximum candidate pool size reached." },
      };
    }

    const count = Math.min(args.count, remainingCapacity);
    const baseMessages = buildGenerationMessages({
      request: ctx.state.request,
      intent: ctx.state.intent,
      focus: args.focus,
      count,
      angles: selectedAngles.filter((angle): angle is CreativeAngle => Boolean(angle)),
      references: references.filter((reference): reference is RetrievedExpression => Boolean(reference)),
      existingCandidates: [...ctx.state.candidates.values()].filter((candidate) => candidate.source !== "retrieved"),
    });
    const requestCase = (messages: ModelMessage[]) =>
      ctx.completeJson<GenerationOutput>({
        schemaName: "comparison_candidates",
        schema: generationDraftSchema,
        schemaJson: toJsonSchema(generationDraftSchema),
        messages,
        temperature: 1,
        maxTokens: 4_200,
      });

    let output = await requestCase(baseMessages);
    const styleIssues = collectLineStyleIssues(output.candidates);
    if (styleIssues.length > 0) {
      const retryMessages: ModelMessage[] = [
        ...baseMessages,
        { role: "system", content: styleRetryMessage(styleIssues) },
      ];
      try {
        output = await requestCase(retryMessages);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        ctx.log.warn("Style retry failed; keeping the first draft for filtering", {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const accepted = [];
    const rejected = [];
    for (const draft of output.candidates) {
      const result = registerCandidate({
        state: ctx.state,
        draft,
        newId: ctx.newId,
      });
      if (result.candidate) {
        accepted.push({
          id: result.candidate.id,
          text: result.candidate.text,
          kind: result.candidate.kind,
          source: result.candidate.source,
          sourceExpressionId: result.candidate.sourceExpressionId,
          explanation: result.candidate.explanation,
        });
      } else if (result.rejection) {
        rejected.push({ text: result.rejection.text, reason: result.rejection.reason });
      }
      if (accepted.length >= count) break;
    }

    if (accepted.length === 0) {
      return {
        ok: false,
        summary: "No new candidates survived the duplicate and quality checks.",
        error: {
          code: "NO_NEW_CANDIDATES",
          message:
            "No generated line survived validation. If a line was rejected for leaked commentary, regenerate it with only the finished comparison in text. Otherwise try a materially different focus or angle, or evaluate the existing pool.",
        },
        data: { rejected },
      };
    }

    return {
      ok: true,
      summary: `Wrote ${accepted.length} new candidate${accepted.length === 1 ? "" : "s"}${rejected.length > 0 ? `; rejected ${rejected.length} repetitive, invalid, or contaminated one${rejected.length === 1 ? "" : "s"}` : ""}.`,
      data: {
        candidates: accepted,
        rejected,
        styleRetryAttempted: styleIssues.length > 0,
        note:
          accepted.length < count
            ? `Only ${accepted.length} of ${count} requested candidates survived deduplication.`
            : undefined,
        poolSize: ctx.state.candidates.size,
      },
      meta: {
        accepted: accepted.length,
        rejected: rejected.length,
        poolSize: ctx.state.candidates.size,
      },
    };
  },
};
