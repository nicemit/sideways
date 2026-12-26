import { registerRetrievedCandidates } from "@/lib/agent/candidates";
import { searchExpressionsArgsSchema } from "@/lib/agent/schemas";
import type { AgentTool, ToolResult } from "@/lib/agent/types";

const MAX_SEARCH_CALLS = 2;

export const searchExpressionsTool: AgentTool = {
  name: "search_expressions",
  description:
    "Search the curated expression library using PostgreSQL full-text search plus pgvector semantic search. Returns library lines with ids, meanings, tags, and a candidateId for each. Use short, concrete queries. The library may be empty or unavailable; in that case continue with original generation instead of retrying.",
  parameters: searchExpressionsArgsSchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = searchExpressionsArgsSchema.parse(rawArgs);
    if (ctx.state.retrievalQueries.length >= MAX_SEARCH_CALLS) {
      return {
        ok: false,
        summary: "Search-call limit reached; use the material already returned or continue with original generation.",
        error: {
          code: "SEARCH_LIMIT",
          message: `At most ${MAX_SEARCH_CALLS} expression searches are allowed per run. Do not retry search; use existing references or generate original lines.`,
        },
        data: { previousQueries: ctx.state.retrievalQueries.length },
        meta: { searchCalls: ctx.state.retrievalQueries.length },
      };
    }
    ctx.state.retrievalQueries.push(args.query);

    if (!ctx.retrieval) {
      ctx.state.warnings.push("The expression library was unavailable; the agent wrote from scratch.");
      return {
        ok: true,
        summary: "Expression library is not configured. Continue with original generation; do not retry search.",
        data: {
          libraryAvailable: false,
          reason: "database_not_configured",
          results: [],
          note: "Proceed with explore_angles and generate_candidates.",
        },
        meta: { libraryAvailable: false, results: 0, libraryTotal: 0, semantic: false, degraded: false },
      };
    }

    let result;
    try {
      result = await ctx.retrieval.search({
        query: args.query,
        limit: args.limit,
        tone: ctx.state.request.tone,
        signal: ctx.signal,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown database error";
      ctx.log.warn("Expression search unavailable", { error: message });
      ctx.state.warnings.push("The expression library could not be reached; the agent wrote from scratch.");
      return {
        ok: true,
        summary: "The expression library is unavailable right now. Continue with original generation; do not retry.",
        data: {
          libraryAvailable: false,
          reason: "database_unavailable",
          results: [],
          note: "Proceed with explore_angles and generate_candidates.",
        },
        meta: { libraryAvailable: false, results: 0, libraryTotal: 0, semantic: false, degraded: false },
      };
    }

    const registered = registerRetrievedCandidates({
      state: ctx.state,
      references: result.expressions,
      newId: ctx.newId,
      maxToRegister: 2,
    });
    const candidateIdByReference = new Map(
      registered.map(({ candidateId, reference }) => [reference.id, candidateId]),
    );
    ctx.state.libraryTotal = result.diagnostics.totalInLibrary;
    ctx.state.libraryMatches += result.expressions.length;

    const data = {
      libraryAvailable: true,
      libraryTotal: result.diagnostics.totalInLibrary,
      diagnostics: result.diagnostics,
      results: result.expressions.map((reference) => ({
        candidateId: candidateIdByReference.get(reference.id) ?? null,
        referenceId: reference.id,
        text: reference.text,
        meaning: reference.meaning,
        kind: reference.kind,
        toneTags: reference.toneTags,
        contextTags: reference.contextTags,
        matchType: reference.matchType,
        retrievalScore: reference.retrievalScore,
      })),
      note:
        result.expressions.length === 0
          ? "No useful matches. Rely on original generation; do not call search again with the same query."
          : "These are library references. Candidates with a candidateId are already in the candidate pool and may be selected without evaluation. Use referenceId for generate_candidates(useRetrievedIds).",
    };

    return {
      ok: true,
      summary:
        result.expressions.length === 0
          ? `No library matches for "${args.query}" (${result.diagnostics.totalInLibrary} expressions available). Proceed with original generation.`
          : `Found ${result.expressions.length} library reference${result.expressions.length === 1 ? "" : "s"} for "${args.query}"; ${registered.length} added to the candidate pool.`,
      data,
      meta: {
        results: result.expressions.length,
        candidates: registered.length,
        libraryTotal: result.diagnostics.totalInLibrary,
        semantic: result.diagnostics.embeddingUsed,
        degraded: Boolean(result.diagnostics.degradedReason),
      },
    };
  },
};
