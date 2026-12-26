import { describe, expect, it } from "vitest";
import { RunBudget } from "@/lib/agent/budget";
import { createAgentTools, getTool } from "@/lib/agent/tools";
import { analyzeIntentTool } from "@/lib/agent/tools/analyze-intent";
import { evaluateCandidatesTool } from "@/lib/agent/tools/evaluate-candidates";
import { exploreAnglesTool } from "@/lib/agent/tools/explore-angles";
import { generateCandidatesTool } from "@/lib/agent/tools/generate-candidates";
import { refineCandidatesTool } from "@/lib/agent/tools/refine-candidates";
import { searchExpressionsTool } from "@/lib/agent/tools/search-expressions";
import type { AgentState, ToolContext } from "@/lib/agent/types";
import { RetrievalService } from "@/lib/retrieval/service";
import {
  FakeExpressionRepository,
  FakeModelProvider,
  candidateRecord,
  makeLimits,
  makeRequest,
  makeState,
  sampleExpression,
  sequentialIds,
  silentLogger,
} from "@/tests/helpers/fakes";
import {
  anglesFixture,
  candidatesFixture,
  evaluationsFixture,
  intentFixture,
  refinementsFixture,
} from "@/tests/helpers/fixtures";

function buildContext(options: {
  state?: AgentState;
  provider?: FakeModelProvider;
  retrieval?: RetrievalService | null;
  newId?: (prefix: string) => string;
}): { context: ToolContext; provider: FakeModelProvider; budget: RunBudget } {
  const provider = options.provider ?? new FakeModelProvider();
  const state = options.state ?? makeState();
  const budget = new RunBudget(makeLimits());
  const controller = new AbortController();
  const newId = options.newId ?? sequentialIds();
  const context: ToolContext = {
    state,
    budget,
    signal: controller.signal,
    log: silentLogger,
    retrieval: options.retrieval ?? null,
    model: provider,
    completeJson: async (request) => {
      budget.consumeModelCall();
      return provider.json(request);
    },
    newId,
    emit: () => undefined,
  };
  return { context, provider, budget };
}

describe("agent tools", () => {
  it("exposes every required tool with a valid JSON schema", () => {
    const tools = createAgentTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "analyze_intent",
      "search_expressions",
      "explore_angles",
      "generate_candidates",
      "evaluate_candidates",
      "refine_candidates",
    ]);
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(40);
      const schema = getTool(tools, tool.name);
      expect(schema).toBeDefined();
    }
  });

  it("analyze_intent stores a validated intent and normalizes a missing clarification question", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("intent_analysis", () =>
      intentFixture({ clarificationNeeded: true, clarificationQuestion: "" }),
    );
    const { context } = buildContext({ provider });

    const result = await analyzeIntentTool.execute({ emphasis: "the credit gap" }, context);

    expect(result.ok).toBe(true);
    expect(context.state.intent?.searchQueries).toEqual(["unrecognized work", "office invisibility"]);
    expect(context.state.intent?.clarificationQuestion).toContain("concrete detail");
    expect(provider.jsonCalls[0]!.schemaName).toBe("intent_analysis");
  });

  it("search_expressions returns an empty but healthy result when the library is empty", async () => {
    const repository = new FakeExpressionRepository();
    repository.countValue = 0;
    const retrieval = new RetrievalService({
      repository,
      embedQuery: async () => [1, 0, 0],
      embeddingModel: "test/embed",
      log: silentLogger,
    });
    const provider = new FakeModelProvider();
    const { context } = buildContext({ retrieval, provider });

    const result = await searchExpressionsTool.execute({ query: "office invisibility", limit: 6 }, context);

    expect(result.ok).toBe(true);
    expect((result.data as { libraryAvailable: boolean }).libraryAvailable).toBe(true);
    expect((result.data as { results: unknown[] }).results).toHaveLength(0);
    expect(repository.lexicalCalls).toHaveLength(0);
    expect(provider.embedCalls).toHaveLength(0);
    expect(context.state.libraryTotal).toBe(0);
  });

  it("enforces the two-search policy in code", async () => {
    const provider = new FakeModelProvider();
    const { context } = buildContext({ provider });

    const first = await searchExpressionsTool.execute({ query: "first discovery", limit: 4 }, context);
    const second = await searchExpressionsTool.execute({ query: "second discovery", limit: 4 }, context);
    const third = await searchExpressionsTool.execute({ query: "third discovery", limit: 4 }, context);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(third.ok).toBe(false);
    expect((third.error as { code: string }).code).toBe("SEARCH_LIMIT");
    expect(context.state.retrievalQueries).toEqual(["first discovery", "second discovery"]);
  });

  it("search_expressions registers retrieved expressions as distinct library candidates", async () => {
    const repository = new FakeExpressionRepository();
    const expression = sampleExpression({ id: "expr_42" });
    repository.lexical = [{ expression, rank: 0.9 }];
    repository.semantic = [{ expression, similarity: 0.8 }];
    const retrieval = new RetrievalService({
      repository,
      embedQuery: async () => [1, 0, 0],
      embeddingModel: "test/embed",
      log: silentLogger,
    });
    const { context } = buildContext({ retrieval });

    const result = await searchExpressionsTool.execute({ query: "lighthouse meetings", limit: 6 }, context);
    const data = result.data as { results: Array<{ candidateId: string | null; referenceId: string }> };

    expect(result.ok).toBe(true);
    expect(data.results).toHaveLength(1);
    expect(data.results[0]!.referenceId).toBe("expr_42");
    const registered = context.state.candidates.get(data.results[0]!.candidateId!);
    expect(registered?.source).toBe("retrieved");
    expect(registered?.sourceExpressionId).toBe("expr_42");
    expect(context.state.libraryMatches).toBe(1);
  });

  it("generate_candidates dedupes, enforces provenance, and rejects invalid references", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        {
          text: "He's the office smoke alarm: loudest when nobody needs saving.",
          source: "generated",
        },
        {
          text: "He's the office smoke alarm: loudest when nobody needs saving.",
          source: "generated",
        },
        {
          text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored.",
          source: "adapted",
          sourceExpressionId: "missing_expression",
        },
        {
          text: "He's a lighthouse with a lanyard: visible from every floor, useful in none.",
          source: "adapted",
          sourceExpressionId: "expr_1",
        },
      ]),
    );
    const state = makeState();
    state.retrieved.set("expr_1", {
      ...sampleExpression({ id: "expr_1", text: "A lighthouse in a meeting: seen by all, guiding no one." }),
      retrievalScore: 1,
      matchType: "both",
      lexicalRank: 1,
      semanticRank: 1,
      similarity: 0.82,
    });
    const { context } = buildContext({ state, provider });

    const result = await generateCandidatesTool.execute(
      { count: 5, focus: "office equipment and invisible labor", angleIds: [], useRetrievedIds: [] },
      context,
    );
    const data = result.data as {
      candidates: Array<{ id: string; source: string; sourceExpressionId?: string | null }>;
      rejected: unknown[];
    };

    expect(result.ok).toBe(true);
    expect(data.candidates).toHaveLength(3);
    expect(data.rejected).toHaveLength(1);
    expect(state.candidates.size).toBe(3);
    expect(state.warnings.join(" ")).toContain("library reference could not be matched");
    const adapted = data.candidates.find((candidate) => candidate.sourceExpressionId === "expr_1");
    expect(adapted?.source).toBe("adapted");
    const invalidReference = data.candidates.find((candidate) => candidate.source === "generated" && candidate.id !== data.candidates[0]!.id);
    expect(invalidReference).toBeDefined();
  });

  it("cleans trailing evaluator commentary from generated candidates before storing them", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        {
          text: "He is a filing cabinet with a motivational poster. Good. Distinct. 18 words. Maybe too niche.",
        },
      ]),
    );
    const state = makeState();
    const { context } = buildContext({ state, provider });

    const result = await generateCandidatesTool.execute(
      { count: 3, focus: "office furniture and self-belief", angleIds: [], useRetrievedIds: [] },
      context,
    );
    const data = result.data as { candidates: Array<{ id: string; text: string }> };

    expect(result.ok).toBe(true);
    expect(data.candidates[0]!.text).toBe("He is a filing cabinet with a motivational poster.");
    expect(state.candidates.get(data.candidates[0]!.id)!.text).toBe(
      "He is a filing cabinet with a motivational poster.",
    );
    expect(state.candidates.get(data.candidates[0]!.id)!.text).not.toContain("Good. Distinct");
  });

  it("rejects candidates made only of evaluator commentary", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "Good. Distinct. Short. Funny. 42 words. Good." }]),
    );
    const state = makeState();
    const { context } = buildContext({ state, provider });

    const result = await generateCandidatesTool.execute(
      { count: 3, focus: "a bad self-review", angleIds: [], useRetrievedIds: [] },
      context,
    );

    expect(result.ok).toBe(false);
    expect((result.error as { code: string }).code).toBe("NO_NEW_CANDIDATES");
    expect((result.data as { rejected: Array<{ reason: string }> }).rejected[0]!.reason).toBe(
      "leaked_commentary",
    );
    expect(state.candidates.size).toBe(0);
  });

  it("evaluate_candidates applies the repetition penalty and rejects unknown ids", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("candidate_evaluations", (request) => {
      const prompt = request.messages.map((message) => message.content).join("\n");
      const ids = [...prompt.matchAll(/id=([a-z]+_\d+)/g)].map((match) => match[1]!);
      return evaluationsFixture([...new Set(ids)]);
    });
    const state = makeState();
    const distinct = candidateRecord("cand_1", "He's a fax machine in a cloud office: diligent and ignored.");
    const duplicateA = candidateRecord("cand_2", "He's the office lighthouse: visible from every meeting, useful in none.");
    const duplicateB = candidateRecord("cand_3", "He's the office lighthouse: visible from every meeting, useful in absolutely none.");
    for (const item of [distinct, duplicateA, duplicateB]) {
      state.candidates.set(item.id, item);
      state.candidateOrder.push(item.id);
    }
    const { context } = buildContext({ state, provider });

    const invalid = await evaluateCandidatesTool.execute({ candidateIds: ["nope_1"] }, context);
    expect(invalid.ok).toBe(false);
    expect((invalid.error as { code: string }).code).toBe("UNKNOWN_CANDIDATE_ID");

    const result = await evaluateCandidatesTool.execute(
      { candidateIds: ["cand_1", "cand_2", "cand_3"] },
      context,
    );

    expect(result.ok).toBe(true);
    const distinctEvaluation = state.evaluations.get("cand_1")!;
    const duplicateEvaluation = state.evaluations.get("cand_2")!;
    expect(distinctEvaluation.weightedScore).toBeGreaterThan(duplicateEvaluation.weightedScore);
    expect(duplicateEvaluation.repetition).not.toBeNull();
    expect(duplicateEvaluation.repetition!.score).toBeGreaterThan(0.8);
    expect(duplicateEvaluation.verdict).not.toBe("keep");
  });

  it("explore_angles skips domains already explored", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("creative_angles", () => anglesFixture(3));
    const state = makeState();
    state.angles.push({
      id: "angle_0",
      domain: "deep-sea biology",
      vehicle: "a research submersible",
      rationale: "Existing angle.",
      exampleSetup: "Existing setup.",
      createdAt: Date.now(),
    });
    const { context } = buildContext({ state, provider });

    const result = await exploreAnglesTool.execute({ direction: "unexpected natural systems", count: 3 }, context);
    const data = result.data as { angles: Array<{ domain: string }> };

    expect(result.ok).toBe(true);
    expect(data.angles).toHaveLength(2);
    expect(data.angles.map((angle) => angle.domain)).not.toContain("deep-sea biology");
  });

  it("refine_candidates stores lineage and the change note", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("refined_candidates", (request) => {
      const prompt = request.messages.map((message) => message.content).join("\n");
      expect(prompt).toContain("cand_1");
      return refinementsFixture([
        {
          text: "He's a fax machine in a cloud office: diligent, obsolete, and still somehow on the distribution list.",
          sourceCandidateId: "cand_1",
          changeNote: "Added a sharper final clause.",
        },
      ]);
    });
    const state = makeState();
    const source = candidateRecord("cand_1", "He's a fax machine in a cloud office: diligent and ignored.");
    state.candidates.set(source.id, source);
    state.candidateOrder.push(source.id);
    const { context } = buildContext({ state, provider });

    const result = await refineCandidatesTool.execute(
      {
        candidateIds: ["cand_1"],
        instruction: "Make the final clause cut harder.",
        count: 1,
      },
      context,
    );
    const data = result.data as { candidates: Array<{ id: string; refinementOf: string }> };

    expect(result.ok).toBe(true);
    expect(data.candidates).toHaveLength(1);
    const refined = state.candidates.get(data.candidates[0]!.id)!;
    expect(refined.refinementOf).toBe("cand_1");
    expect(refined.changeNote).toContain("sharper");
    expect(refined.source).toBe("generated");
  });

  it("returns an actionable tool error when the model produces only duplicates", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "He's the office lighthouse: visible from every meeting, useful in none." }]),
    );
    const state = makeState();
    state.request = makeRequest({ avoid: ["He's the office lighthouse: visible from every meeting, useful in none."] });
    const { context } = buildContext({ state, provider });

    const result = await generateCandidatesTool.execute(
      { count: 3, focus: "office equipment", angleIds: [], useRetrievedIds: [] },
      context,
    );

    expect(result.ok).toBe(false);
    expect((result.error as { code: string }).code).toBe("NO_NEW_CANDIDATES");
  });
});
