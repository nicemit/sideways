import { registerCandidate } from "@/lib/agent/candidates";
import { buildRefinementMessages } from "@/lib/agent/prompts";
import { refineCandidatesArgsSchema, refinementDraftSchema, toJsonSchema } from "@/lib/agent/schemas";
import type { AgentTool, Candidate } from "@/lib/agent/types";
import { z } from "zod";

type RefinementOutput = z.infer<typeof refinementDraftSchema>;

export const refineCandidatesTool: AgentTool = {
  name: "refine_candidates",
  description:
    "Rewrite one to three promising candidates that have a specific fixable weakness. Returns new candidate ids with lineage. Use sparingly: never polish candidates that are fundamentally off-brief. The text field must contain only the improved line; editing notes stay in changeNote.",
  parameters: refineCandidatesArgsSchema,
  async execute(rawArgs, ctx) {
    const args = refineCandidatesArgsSchema.parse(rawArgs);
    const uniqueIds = [...new Set(args.candidateIds)];
    const sources = uniqueIds.map((id) => ctx.state.candidates.get(id));
    const missing = uniqueIds.filter((_id, index) => !sources[index]);
    if (missing.length > 0) {
      return {
        ok: false,
        summary: "Some candidate ids do not exist.",
        error: {
          code: "UNKNOWN_CANDIDATE_ID",
          message: `Unknown candidate ids: ${missing.join(", ")}.`,
        },
      };
    }

    const validSources = sources.filter((source): source is Candidate => Boolean(source));
    const output = await ctx.completeJson<RefinementOutput>({
      schemaName: "refined_candidates",
      schema: refinementDraftSchema,
      schemaJson: toJsonSchema(refinementDraftSchema),
      messages: buildRefinementMessages({
        request: ctx.state.request,
        intent: ctx.state.intent,
        candidates: validSources.map((candidate) => ({
          candidate,
          evaluation: ctx.state.evaluations.get(candidate.id) ?? null,
        })),
        instruction: args.instruction,
        count: args.count,
      }),
      temperature: 0.9,
      maxTokens: 5_000,
    });

    const accepted = [];
    const rejected = [];
    for (const draft of output.refinements) {
      const sourceId = draft.sourceCandidateId && validSources.some((source) => source.id === draft.sourceCandidateId)
        ? draft.sourceCandidateId
        : validSources[0]?.id ?? null;
      const result = registerCandidate({
        state: ctx.state,
        draft,
        newId: ctx.newId,
        refinementOf: sourceId,
      });
      if (result.candidate) {
        accepted.push({
          id: result.candidate.id,
          text: result.candidate.text,
          source: result.candidate.source,
          refinementOf: result.candidate.refinementOf,
          changeNote: result.candidate.changeNote,
          explanation: result.candidate.explanation,
        });
      } else if (result.rejection) {
        rejected.push({ text: result.rejection.text, reason: result.rejection.reason });
      }
      if (accepted.length >= args.count) break;
    }

    if (accepted.length === 0) {
      return {
        ok: false,
        summary: "No refined candidates survived deduplication.",
        error: {
          code: "NO_REFINED_CANDIDATES",
          message: "The refinements were too close to existing lines. Evaluate the pool and finish, or change the instruction.",
        },
        data: { rejected },
      };
    }

    return {
      ok: true,
      summary: `Refined ${accepted.length} candidate${accepted.length === 1 ? "" : "s"}${rejected.length > 0 ? `; rejected ${rejected.length} as repetitive or contaminated` : ""}. Evaluate the new versions before selecting them.`,
      data: {
        candidates: accepted,
        rejected,
        note: "New candidate ids need a fresh evaluation before final selection.",
      },
      meta: { accepted: accepted.length, rejected: rejected.length },
    };
  },
};
