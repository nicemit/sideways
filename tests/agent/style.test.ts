import { describe, expect, it } from "vitest";
import { RunBudget } from "@/lib/agent/budget";
import { buildGenerationMessages } from "@/lib/agent/prompts";
import {
  BANNED_PROPS,
  LINE_WORD_LIMIT,
  inspectLineStyle,
  rotateJokeFormats,
} from "@/lib/agent/style";
import { generateCandidatesTool } from "@/lib/agent/tools/generate-candidates";
import type { AgentState, ToolContext } from "@/lib/agent/types";
import {
  FakeModelProvider,
  makeLimits,
  makeRequest,
  makeState,
  sequentialIds,
  silentLogger,
} from "@/tests/helpers/fakes";
import { candidatesFixture } from "@/tests/helpers/fixtures";

function buildContext(state: AgentState, provider: FakeModelProvider): ToolContext {
  const budget = new RunBudget(makeLimits());
  const controller = new AbortController();
  return {
    state,
    budget,
    signal: controller.signal,
    log: silentLogger,
    retrieval: null,
    model: provider,
    completeJson: async (request) => {
      budget.consumeModelCall();
      return provider.json(request);
    },
    newId: sequentialIds(),
    emit: () => undefined,
  };
}

describe("British motoring pamphlet style rules", () => {
  it("accepts a dry line within the cap and rejects banned props and the like-a-trying template", () => {
    expect(inspectLineStyle("Rapid in the brochure, stationary in the outside lane. Verdict: optimistic.").ok).toBe(
      true,
    );

    for (const prop of BANNED_PROPS) {
      expect(inspectLineStyle(`It has the grace of a ${prop}.`).ok).toBe(false);
    }

    const template = inspectLineStyle("He is like a fridge trying to be a radiator.");
    expect(template.ok).toBe(false);
    expect(template.issues.map((issue) => issue.code)).toContain("banned_template");
  });

  it("enforces the 26-word cap and formats checks", () => {
    const long = Array.from({ length: LINE_WORD_LIMIT + 1 }, () => "word").join(" ");
    expect(inspectLineStyle(long).issues.map((issue) => issue.code)).toContain("too_many_words");
    expect(inspectLineStyle("Here is a line: dry as a biscuit.").issues.map((issue) => issue.code)).toContain(
      "preamble",
    );
    expect(inspectLineStyle("A tidy engine! #motoring").issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["hashtag", "exclamation"]),
    );
    expect(inspectLineStyle("A tidy engine 🔧").issues.map((issue) => issue.code)).toContain("emoji");
  });

  it("rotates formats and puts all four in the server prompt", () => {
    const orders = new Set(
      ["a", "b", "c", "d"].map((variation) =>
        rotateJokeFormats(variation).map((format) => format.id).join(","),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);

    const messages = buildGenerationMessages({
      request: makeRequest({ variation: "test-run" }),
      intent: null,
      focus: "office equipment",
      count: 4,
      angles: [],
      references: [],
      existingCandidates: [],
    });
    const prompt = messages.map((message) => message.content).join("\n");
    expect(prompt).toContain("Two-sentence deadpan verdict");
    expect(prompt).toContain("Mismatched technical spec pair");
    expect(prompt).toContain("Dry understatement");
    expect(prompt).toContain("Concrete mechanical comparison");
    expect(prompt).toContain("Maximum 26 words");
    expect(prompt).toContain("container ship");
    expect(prompt).toContain("tapestry");
    expect(prompt).toContain("like a ... trying to ...");
  });

  it("retries once on a banned prop and uses the clean retry", async () => {
    const provider = new FakeModelProvider();
    let calls = 0;
    provider.jsonFor("comparison_candidates", () => {
      calls += 1;
      return calls === 1
        ? candidatesFixture([{ text: "He is a container ship of a colleague." }])
        : candidatesFixture([{ text: "He is a filing cabinet with a motivational poster." }]);
    });
    const state = makeState();
    const context = buildContext(state, provider);

    const result = await generateCandidatesTool.execute(
      { count: 3, focus: "office furniture", angleIds: [], useRetrievedIds: [] },
      context,
    );

    expect(result.ok).toBe(true);
    expect(provider.jsonCalls).toHaveLength(2);
    expect(provider.jsonCalls[1]!.messages.at(-1)!.content).toContain("Editing gate");
    expect((result.data as { styleRetryAttempted: boolean }).styleRetryAttempted).toBe(true);
    expect(state.candidates.get("cand_1")!.text).toBe(
      "He is a filing cabinet with a motivational poster.",
    );
  });

  it("drops a line that still breaks the style rules after the single retry", async () => {
    const provider = new FakeModelProvider();
    provider.jsonFor("comparison_candidates", () =>
      candidatesFixture([{ text: "He is like a fridge trying to be a radiator." }]),
    );
    const state = makeState();
    const context = buildContext(state, provider);

    const result = await generateCandidatesTool.execute(
      { count: 3, focus: "office appliances", angleIds: [], useRetrievedIds: [] },
      context,
    );

    expect(result.ok).toBe(false);
    expect(provider.jsonCalls).toHaveLength(2);
    expect((result.data as { rejected: Array<{ reason: string }> }).rejected[0]!.reason).toBe(
      "banned_template",
    );
    expect(state.candidates.size).toBe(0);
  });
});
