import { MAX_CANDIDATES, registerCandidate } from "@/lib/agent/candidates";
import { buildGenerationMessages } from "@/lib/agent/prompts";
import { draftAndPickSchema, generateCandidatesArgsSchema, toJsonSchema } from "@/lib/agent/schemas";
import { collectLineStyleIssues, styleRetryMessage } from "@/lib/agent/style";
import type { AgentTool, CreativeAngle } from "@/lib/agent/types";
import type { ModelMessage } from "@/lib/model/types";
import type { RetrievedExpression } from "@/lib/retrieval/types";
import { z } from "zod";

type DraftAndPickOutput = z.infer<typeof draftAndPickSchema>;

export const generateCandidatesTool: AgentTool = {
  name: "generate_candidates",
  description:
    "Run the draft-and-pick line step in one structured call: draft three rough candidates (household object, minor mechanical annoyance, blunt observation), reject symmetrical or clever ones, and register only the single oddest winner. Every line is checked for house style, duplication, leaked commentary, and the user's avoid list.",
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

    const baseMessages = buildGenerationMessages({
      request: ctx.state.request,
      intent: ctx.state.intent,
      focus: args.focus,
      count: Math.min(args.count, remainingCapacity),
      angles: selectedAngles.filter((angle): angle is CreativeAngle => Boolean(angle)),
      references: references.filter((reference): reference is RetrievedExpression => Boolean(reference)),
      existingCandidates: [...ctx.state.candidates.values()].filter((candidate) => candidate.source !== "retrieved"),
    });
    const requestCase = (messages: ModelMessage[]) =>
      ctx.completeJson<DraftAndPickOutput>({
        schemaName: "comparison_candidates",
        schema: draftAndPickSchema,
        schemaJson: toJsonSchema(draftAndPickSchema),
        messages,
        temperature: 0.9,
        maxTokens: 4_200,
      });

    let output = await requestCase(baseMessages);
    const styleIssues = collectLineStyleIssues(output.drafts);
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
    const rejected: Array<{ text: string; reason: string }> = output.rejected.map((item) => ({
      text: item.text,
      reason: "model_rejected",
    }));

    const winnerIndex = Math.max(0, Math.min(output.drafts.length - 1, output.winnerIndex));
    const rejectedTexts = new Set(output.rejected.map((item) => item.text.trim().toLowerCase()));
    const candidateOrder = [
      winnerIndex,
      ...output.drafts.map((_draft, index) => index).filter((index) => index !== winnerIndex),
    ].filter((index) => {
      const draft = output.drafts[index];
      return draft ? !rejectedTexts.has(draft.text.trim().toLowerCase()) : false;
    });

    for (const index of candidateOrder) {
      const draft = output.drafts[index];
      if (!draft) continue;
      const result = registerCandidate({
        state: ctx.state,
        draft: {
          text: draft.text,
          kind: output.kind,
          explanation: output.explanation,
          source: output.source,
          sourceExpressionId: output.sourceExpressionId,
          angle: output.angle,
        },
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
          slot: draft.slot,
        });
        break;
      }
      if (result.rejection) {
        rejected.push({ text: result.rejection.text, reason: result.rejection.reason });
      }
    }

    if (accepted.length === 0) {
      return {
        ok: false,
        summary: "No drafted line survived the house-style and duplicate checks.",
        error: {
          code: "NO_NEW_CANDIDATES",
          message:
            "No drafted line survived validation. Draft three fresh candidates in the household, mechanical, and blunt slots, avoiding banned shapes, commentary leaks, and duplicates.",
        },
        data: { rejected, draftsConsidered: output.drafts.length },
      };
    }

    return {
      ok: true,
      summary: `Picked one line from ${output.drafts.length} rough drafts${rejected.length > 0 ? `; rejected ${rejected.length}` : ""}.`,
      data: {
        candidates: accepted,
        rejected,
        draftsConsidered: output.drafts.length,
        styleRetryAttempted: styleIssues.length > 0,
        poolSize: ctx.state.candidates.size,
      },
      meta: {
        accepted: accepted.length,
        rejected: rejected.length,
        draftsConsidered: output.drafts.length,
        poolSize: ctx.state.candidates.size,
      },
    };
  },
};
