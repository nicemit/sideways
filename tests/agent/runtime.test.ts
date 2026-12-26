import { describe, expect, it } from "vitest";
import { runAgent } from "@/lib/agent/runtime";
import { SidewaysError } from "@/lib/errors";
import { RetrievalService } from "@/lib/retrieval/service";
import {
  FakeExpressionRepository,
  FakeModelProvider,
  chatStop,
  chatToolCalls,
  makeLimits,
  makeRequest,
  sampleExpression,
  sequentialIds,
  silentLogger,
  toolCall,
} from "@/tests/helpers/fakes";
import {
  anglesFixture,
  candidatesFixture,
  evaluationsFromPrompt,
  finalizationFromPrompt,
  intentFixture,
} from "@/tests/helpers/fixtures";

function providerWithFinalizer() {
  const provider = new FakeModelProvider();
  provider.jsonFor("final_comparison_set", (request) => finalizationFromPrompt(request));
  return provider;
}

function retrievalWithExpression(text = "He's a lighthouse in meetings: visible from every angle, useful from none.") {
  const repository = new FakeExpressionRepository();
  const expression = sampleExpression({ id: "expr_1", text });
  repository.lexical = [{ expression, rank: 1 }];
  repository.semantic = [{ expression, similarity: 0.9 }];
  return new RetrievalService({
    repository,
    embedQuery: async () => [1, 0, 0],
    embeddingModel: "test/embedding",
    log: silentLogger,
  });
}

function finalizerCalls(provider: FakeModelProvider): number {
  return provider.jsonCalls.filter((call) => call.schemaName === "final_comparison_set").length;
}

describe("agent runtime", () => {
  it("runs a one-tool-per-turn loop, evaluates candidates, and records a redacted ledger", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("intent_analysis", () => intentFixture());
    provider.jsonFor("creative_angles", () => anglesFixture(3));
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        {
          text: "He's the office lighthouse: visible from every meeting, useful in none.",
          kind: "metaphor",
        },
        {
          text: "He's a vending machine of effort: exact change required, no promotion dispensed.",
          kind: "metaphor",
        },
        {
          text: "He works like a lighthouse keeper in a town with no sea.",
          kind: "simile",
        },
      ]),
    );
    provider.jsonFor("candidate_evaluations", (request) =>
      evaluationsFromPrompt(request, {
        cand_1: { relevance: 9, originality: 9, humor: 9, toneFit: 9, naturalness: 9, overall: 9 },
        cand_2: { relevance: 8, originality: 7, humor: 8, toneFit: 8, naturalness: 8, overall: 8 },
        cand_3: { relevance: 6, originality: 6, humor: 6, toneFit: 6, naturalness: 6, overall: 6 },
      }),
    );

    provider.chatQueue = [
      chatToolCalls([toolCall("analyze_intent", { emphasis: "the gap between effort and credit" })]),
      chatToolCalls([toolCall("search_expressions", { query: "office invisibility lighthouse" })]),
      chatToolCalls([toolCall("explore_angles", { direction: "unexpected workplace machinery", count: 3 })]),
      chatToolCalls([
        toolCall("generate_candidates", {
          count: 3,
          focus: "invisible labor in a corporate ritual",
          angleIds: [],
        }),
      ]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1", "cand_2", "cand_3"] })]),
      chatStop("Enough material."),
    ];

    const events: string[] = [];
    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
      onEvent: (event) => events.push(event.type),
    });

    expect(result.status).toBe("ok");
    expect(result.comparisons).toHaveLength(3);
    expect(result.comparisons[0]!.scores?.overall).toBe(9);
    expect(result.comparisons[0]!.weightedScore).toBeGreaterThan(result.comparisons[1]!.weightedScore!);
    expect(result.comparisons.every((comparison) => comparison.source === "generated")).toBe(true);
    expect(result.meta.iterations).toBe(6);
    expect(result.meta.toolCalls).toBe(5);
    expect(result.meta.modelCalls).toBe(11);
    expect(result.meta.stopReason).toBe("completed");
    expect(result.meta.finalization).toBe("model");
    expect(result.meta.toolsUsed).toEqual([
      "analyze_intent",
      "search_expressions",
      "explore_angles",
      "generate_candidates",
      "evaluate_candidates",
    ]);
    expect(result.trace.some((event) => event.type === "completed")).toBe(true);
    expect(events).toContain("finalizing");
    expect(provider.chatCalls[1]!.messages.filter((message) => message.role === "tool")).toHaveLength(1);
    expect(provider.chatCalls[1]!.messages.find((message) => message.role === "tool")!.content).toContain(
      "Analyzed the brief",
    );

    expect(result.ledger.turns).toHaveLength(6);
    expect(result.ledger.turns[0]!.selectedTools).toEqual(["analyze_intent"]);
    expect(result.ledger.toolCalls).toHaveLength(5);
    expect(result.ledger.stopReason).toBe("completed");
    expect(result.ledger.finalization).toBe("model");
    expect(result.ledger.recoveryAttempts).toEqual({ commentary: 0, quality: 0 });
    expect(result.ledger.toolCalls[0]!.arguments.emphasis).toEqual({
      redacted: true,
      length: "the gap between effort and credit".length,
    });
    expect(result.ledger.iterations).toBe(6);
    expect(result.ledger.modelCalls).toBe(11);
    expect(result.ledger.toolCallsCount).toBe(5);
    expect(result.ledger.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.ledger.toolCalls[0]!.outcome).toBe("ok");
    expect(result.ledger.toolCalls[0]!.summary).toContain("Brief analyzed");
    expect(JSON.stringify(result.ledger)).not.toContain("gap between effort and credit");
    expect(JSON.stringify(result.ledger)).not.toContain("office invisibility lighthouse");
  });

  it("executes only the first tool call in a turn and lets the model re-request the deferred one", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        { text: "He's a parking meter for praise: exact change required, never enough." },
        { text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored." },
        { text: "He works like a lighthouse in a town that stopped looking at the sea." },
      ]),
    );
    provider.jsonFor("candidate_evaluations", (request) => evaluationsFromPrompt(request));
    provider.chatQueue = [
      chatToolCalls([
        toolCall("generate_candidates", { count: 3, focus: "office machinery" }),
        toolCall("evaluate_candidates", { candidateIds: ["cand_1", "cand_2", "cand_3"] }),
      ]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1", "cand_2", "cand_3"] })]),
      chatStop("Done."),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    const firstTurnMessages = provider.chatCalls[1]!.messages.filter((message) => message.role === "tool");
    expect(firstTurnMessages).toHaveLength(2);
    expect(JSON.parse(firstTurnMessages[1]!.content).error.code).toBe("TOOL_CALL_DEFERRED");
    expect(result.meta.toolCalls).toBe(2);
    expect(result.meta.iterations).toBe(3);
    expect(result.meta.modelCalls).toBe(6);
    expect(result.comparisons).toHaveLength(3);
    expect(result.ledger.turns[0]!.deferredForObservation).toBe(1);
    expect(result.ledger.toolCalls.filter((entry) => entry.outcome === "deferred")).toHaveLength(1);
    expect(result.ledger.toolCalls.filter((entry) => entry.tool === "evaluate_candidates")).toHaveLength(2);
    expect(finalizerCalls(provider)).toBe(1);
  });

  it("returns clean text when the generator leaks a self-review, with explanation kept separate", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        {
          text: "I'm fine is a meringue: whip it in at soft peaks and you get glossy peaks; say it three minutes late and you're scraping a sad puddle out of the bowl with a spatula. Timing and pastry. Good. Distinct. Short. Funny. But 'soft peaks' maybe niche. Fine. Good. 42 words. Good.",
        },
      ]),
    );
    provider.jsonFor("candidate_evaluations", (request) => evaluationsFromPrompt(request));
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "timing and pastry" })]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1"] })]),
      chatStop("Done."),
    ];

    const result = await runAgent({
      request: makeRequest({ idea: "Describe an apology that arrives too late." }),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    expect(result.status).toBe("ok");
    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]!.text).toBe(
      "I'm fine is a meringue: whip it in at soft peaks and you get glossy peaks; say it three minutes late and you're scraping a sad puddle out of the bowl with a spatula.",
    );
    expect(result.comparisons[0]!.text).not.toContain("Good. Distinct");
    expect(result.comparisons[0]!.text).not.toContain("42 words");
    expect(result.comparisons[0]!.explanation).not.toContain("Good. Distinct");
    expect(result.comparisons[0]!.explanation).not.toContain("42 words");
    expect(result.ledger.recoveryAttempts).toEqual({ commentary: 0, quality: 0 });
  });

  it("requests one bounded regeneration after a commentary rejection", async () => {
    const provider = providerWithFinalizer();
    let generationCalls = 0;
    provider.jsonFor("comparison_candidates", () => {
      generationCalls += 1;
      return generationCalls === 1
        ? candidatesFixture([{ text: "Good. Distinct. Short. Funny. 42 words. Good." }])
        : candidatesFixture([{ text: "He's a filing cabinet with a motivational poster." }]);
    });
    provider.jsonFor("candidate_evaluations", (request) => evaluationsFromPrompt(request));
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "a bad self-review" })]),
      chatStop("I am done."),
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "a clean line" })]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1"] })]),
      chatStop("Now done."),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    expect(provider.chatCalls).toHaveLength(5);
    expect(result.comparisons[0]!.text).toBe("He's a filing cabinet with a motivational poster.");
    expect(result.meta.iterations).toBe(5);
    expect(result.meta.toolCalls).toBe(3);
    expect(result.meta.modelCalls).toBe(9);
    expect(result.ledger.recoveryAttempts.commentary).toBe(1);
    expect(result.ledger.recoveries.some((recovery) => recovery.kind === "commentary")).toBe(true);
    expect(result.ledger.turns[2]!.recovery).toBe("commentary");
    const nudge = provider.chatCalls[2]!.messages.find(
      (message) => message.role === "system" && message.content.includes("Recovery gate"),
    );
    expect(nudge).toBeDefined();
    expect(
      result.ledger.toolCalls.some(
        (entry) => entry.rejections?.leaked_commentary === 1 && entry.outcome === "error",
      ),
    ).toBe(true);
    expect(JSON.stringify(result.ledger)).not.toContain("42 words");
    expect(JSON.stringify(result.ledger)).not.toContain("a bad self-review");
  });

  it("nudges once for evaluation and still excludes unevaluated generated candidates", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        { text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored." },
        { text: "He's a treadmill desk with a corner office: expensive and stationary." },
      ]),
    );
    provider.chatQueue = [
      chatToolCalls([toolCall("search_expressions", { query: "office invisibility" })]),
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "office machinery" })]),
      chatStop("Done."),
      chatStop("Still done."),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: retrievalWithExpression(),
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]!.source).toBe("retrieved");
    expect(result.meta.evaluatedCount).toBe(0);
    expect(result.meta.iterations).toBe(4);
    expect(result.meta.toolCalls).toBe(2);
    expect(result.meta.modelCalls).toBe(6);
    expect(result.ledger.recoveryAttempts.quality).toBe(1);
    expect(result.ledger.recoveries.some((recovery) => recovery.kind === "quality")).toBe(true);
    const qualityNudge = provider.chatCalls[3]!.messages.find(
      (message) => message.role === "system" && message.content.includes("Quality gate"),
    );
    expect(qualityNudge).toBeDefined();
    expect(result.ledger.turns[3]!.recovery).toBe("quality");
    expect(result.meta.stopReason).toBe("completed");
  });

  it("does not start a recovery turn when the iteration budget is exhausted", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "Good. Distinct. Short. Funny. 42 words. Good." }]),
    );
    provider.chatQueue = [
      chatToolCalls([toolCall("search_expressions", { query: "office invisibility" })]),
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "a bad self-review" })]),
      chatStop("Done."),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: retrievalWithExpression(),
      limits: makeLimits({ maxIterations: 3 }),
      newId: sequentialIds(),
    });

    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]!.source).toBe("retrieved");
    expect(result.ledger.recoveryAttempts).toEqual({ commentary: 0, quality: 0 });
    expect(provider.chatCalls).toHaveLength(3);
    expect(
      provider.chatCalls.some((call) =>
        call.messages.some((message) => message.role === "system" && message.content.includes("Recovery gate")),
      ),
    ).toBe(false);
    expect(result.meta.stopReason).toBe("completed");
  });

  it("does not start a recovery turn when the model-call budget is exhausted", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "Good. Distinct. Short. Funny. 42 words. Good." }]),
    );
    provider.chatQueue = [
      chatToolCalls([toolCall("search_expressions", { query: "office invisibility" })]),
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "a bad self-review" })]),
      chatStop("Done."),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: retrievalWithExpression(),
      limits: makeLimits({ maxModelCalls: 4 }),
      newId: sequentialIds(),
    });

    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]!.source).toBe("retrieved");
    expect(result.meta.modelCalls).toBe(4);
    expect(result.ledger.recoveryAttempts).toEqual({ commentary: 0, quality: 0 });
    expect(provider.chatCalls).toHaveLength(3);
    expect(result.meta.finalization).toBe("fallback");
    expect(result.ledger.finalization).toBe("fallback");
    expect(result.meta.warnings.join(" ")).toContain("final editing pass");
  });

  it("rejects malformed and unknown tool calls before they execute", async () => {
    const provider = new FakeModelProvider();
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 99 })]),
      chatToolCalls([toolCall("not_a_real_tool", { anything: true })]),
      chatStop("I cannot continue."),
    ];

    await expect(
      runAgent({
        request: makeRequest(),
        model: provider,
        retrieval: null,
        limits: makeLimits(),
        newId: sequentialIds(),
      }),
    ).rejects.toMatchObject({ code: "NO_RESULTS" });

    expect(provider.jsonCalls).toHaveLength(0);
    const toolMessages = provider.chatCalls[2]!.messages.filter((message) => message.role === "tool");
    expect(toolMessages).toHaveLength(2);
    const contents = toolMessages.map((message) => JSON.parse(message.content));
    expect(contents[0].error.code).toBe("INVALID_TOOL_ARGUMENTS");
    expect(contents[1].error.code).toBe("UNKNOWN_TOOL");
  });

  it("stops at the iteration limit and still finalizes evaluated candidates", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        { text: "He's a parking meter for praise: exact change required, never enough." },
        { text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored." },
        { text: "He works like a lighthouse in a town that stopped looking at the sea." },
      ]),
    );
    provider.jsonFor("candidate_evaluations", (request) => evaluationsFromPrompt(request));
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "office machinery" })]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1", "cand_2", "cand_3"] })]),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: null,
      limits: makeLimits({ maxIterations: 2 }),
      newId: sequentialIds(),
    });

    expect(result.meta.iterations).toBe(2);
    expect(result.meta.toolCalls).toBe(2);
    expect(result.comparisons.length).toBeGreaterThan(0);
    expect(result.meta.stopReason).toBe("iteration_limit");
    expect(result.meta.warnings.join(" ")).toContain("iteration limit");
    expect(provider.chatCalls).toHaveLength(2);
  });

  it("enforces the global tool-call limit and finalizes eligible retrieved results", async () => {
    const provider = providerWithFinalizer();
    provider.chatQueue = [
      chatToolCalls([
        toolCall("search_expressions", { query: "office invisibility" }),
        toolCall("generate_candidates", { count: 3, focus: "office equipment" }),
      ]),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: retrievalWithExpression(),
      limits: makeLimits({ maxToolCalls: 1 }),
      newId: sequentialIds(),
    });

    expect(result.meta.toolCalls).toBe(1);
    expect(result.meta.evaluatedCount).toBe(0);
    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]!.source).toBe("retrieved");
    expect(result.meta.stopReason).toBe("tool_call_limit");
    expect(result.trace.some((event) => event.type === "limit")).toBe(true);
    expect(result.meta.warnings.join(" ")).toContain("tool-call limit");
    const toolMessages = provider.liveChatCalls[0]!.messages.filter((message) => message.role === "tool");
    expect(toolMessages).toHaveLength(2);
    expect(JSON.parse(toolMessages[1]!.content).error.code).toBe("TOOL_CALL_LIMIT");
    expect(result.ledger.toolCalls.some((entry) => entry.errorCode === "TOOL_CALL_LIMIT")).toBe(true);
  });

  it("refuses to return unevaluated generated candidates when no eligible fallback exists", async () => {
    const provider = providerWithFinalizer();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored." }]),
    );
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "office equipment" })]),
    ];

    await expect(
      runAgent({
        request: makeRequest(),
        model: provider,
        retrieval: null,
        limits: makeLimits({ maxIterations: 1 }),
        newId: sequentialIds(),
      }),
    ).rejects.toMatchObject({ code: "NO_RESULTS" });

    expect(finalizerCalls(provider)).toBe(1);
  });

  it("falls back to evaluated candidates when the provider fails after evaluation", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([
        { text: "He's a fax machine in a cloud office: diligent, obsolete, and ignored." },
        { text: "He's the office lighthouse: visible from every meeting, useful in none." },
        { text: "He's a treadmill desk with a corner office: expensive and stationary." },
      ]),
    );
    provider.jsonFor("candidate_evaluations", (request) => evaluationsFromPrompt(request));
    provider.jsonFor("final_comparison_set", () => new SidewaysError("PROVIDER_ERROR", "provider exploded"));
    provider.chatQueue = [
      chatToolCalls([toolCall("generate_candidates", { count: 3, focus: "office equipment" })]),
      chatToolCalls([toolCall("evaluate_candidates", { candidateIds: ["cand_1", "cand_2", "cand_3"] })]),
      new SidewaysError("PROVIDER_ERROR", "provider exploded"),
    ];

    const result = await runAgent({
      request: makeRequest(),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    expect(result.status).toBe("partial");
    expect(result.comparisons).toHaveLength(3);
    expect(result.meta.warnings.join(" ")).toContain("final editing pass");
    expect(result.meta.stopReason).toBe("provider_failure");
    expect(result.meta.finalization).toBe("fallback");
    expect(result.ledger.finalization).toBe("fallback");
    expect(result.trace.some((event) => event.type === "limit")).toBe(true);
  });

  it("surfaces a provider failure when nothing has been generated yet", async () => {
    const provider = new FakeModelProvider();
    provider.chatQueue = [new SidewaysError("PROVIDER_AUTH", "bad credentials")];

    await expect(
      runAgent({
        request: makeRequest(),
        model: provider,
        retrieval: null,
        limits: makeLimits(),
        newId: sequentialIds(),
      }),
    ).rejects.toMatchObject({ code: "PROVIDER_AUTH" });
  });

  it("asks for clarification without calling the finalizer", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("intent_analysis", () =>
      intentFixture({
        clarificationNeeded: true,
        clarificationQuestion: "Who is this person to you, and what outcome are you hoping for?",
      }),
    );
    provider.chatQueue = [
      chatToolCalls([toolCall("analyze_intent", { emphasis: "" })]),
      chatStop("I need one detail before choosing a direction."),
    ];

    const result = await runAgent({
      request: makeRequest({ idea: "Describe this thing." }),
      model: provider,
      retrieval: null,
      limits: makeLimits(),
      newId: sequentialIds(),
    });

    expect(result.status).toBe("clarification");
    expect(result.comparisons).toHaveLength(0);
    expect(result.clarificationQuestion).toContain("Who is this person");
    expect(result.meta.stopReason).toBe("clarification");
    expect(result.meta.finalization).toBe("none");
    expect(result.ledger.finalization).toBe("none");
    expect(provider.jsonCalls.some((call) => call.schemaName === "final_comparison_set")).toBe(false);
  });

  it("returns a timeout error when the deadline expires before any candidate exists", async () => {
    const provider = new FakeModelProvider();
    provider.chatQueue = [
      (request) =>
        new Promise((_resolve, reject) => {
          if (!request.signal) {
            reject(new Error("No signal supplied"));
            return;
          }
          if (request.signal.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          request.signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    ];

    await expect(
      runAgent({
        request: makeRequest(),
        model: provider,
        retrieval: null,
        limits: makeLimits({ timeoutMs: 80, toolTimeoutMs: 50 }),
        newId: sequentialIds(),
      }),
    ).rejects.toMatchObject({ code: "AGENT_TIMEOUT" });
  });

  it("returns NO_RESULTS when the model stops without candidates or clarification", async () => {
    const provider = new FakeModelProvider();
    provider.chatQueue = [chatStop("I have nothing.")];

    await expect(
      runAgent({
        request: makeRequest(),
        model: provider,
        retrieval: null,
        limits: makeLimits(),
        newId: sequentialIds(),
      }),
    ).rejects.toMatchObject({ code: "NO_RESULTS" });
  });
});
