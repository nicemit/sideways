import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dismissGenerationNotice,
  getGenerationState,
  hydrateDraft,
  startGeneration,
  updateDraft,
} from "@/lib/generation-store";
import { memoryStorage } from "@/tests/helpers/history";

const encoder = new TextEncoder();

function sseResponse(frames: string[]): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) controller.enqueue(encoder.encode(frame));
        controller.close();
      },
    }),
    { status: 200, headers: { "Content-Type": "text/event-stream" } },
  );
}

const brief = {
  idea: "A colleague who schedules meetings to plan other meetings.",
  tone: "sarcastic" as const,
  context: "workplace" as const,
  effect: "laugh" as const,
  length: "balanced" as const,
};

afterEach(() => {
  vi.unstubAllGlobals();
  dismissGenerationNotice();
});

describe("generation store", () => {
  it("completes in the background and publishes a success notice with history", async () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", {
      localStorage: storage,
      location: { pathname: "/wall" },
    });

    const result = {
      status: "ok",
      summary: "A few lines about meetings.",
      clarificationQuestion: null,
      comparisons: [
        {
          id: "cand_1",
          text: "He's a calendar with a pulse.",
          kind: "metaphor",
          source: "generated",
          explanation: "It makes a schedule feel human.",
          scores: null,
          weightedScore: null,
          sourceExpression: null,
          origin: null,
        },
      ],
    };

    const fetchMock = vi.fn(async () =>
      sseResponse([
        `event: trace\ndata: ${JSON.stringify({ type: "tool_started", message: "Writing fresh comparisons" })}\n\n`,
        `event: result\ndata: ${JSON.stringify(result)}\n\n`,
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    await startGeneration(brief, []);
    const state = getGenerationState();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(state.status).toBe("success");
    expect(state.result?.comparisons[0]?.text).toBe("He's a calendar with a pulse.");
    expect(state.activeBrief?.idea).toBe(brief.idea);
    expect(state.notice?.kind).toBe("success");
    expect(state.notice?.title).toContain("ready");
    expect(state.history[0]?.primary.text).toBe("He's a calendar with a pulse.");
  });

  it("keeps form fields across navigation and reload via the store and session storage", () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", {
      sessionStorage: storage,
      localStorage: memoryStorage().storage,
      location: { pathname: "/why" },
    });

    updateDraft({
      idea: "A car that looks fast and isn't.",
      tone: "dark",
      context: "workplace",
      effect: "roast",
      length: "short",
      effectTouched: true,
    });
    expect(getGenerationState().draft).toMatchObject({
      idea: "A car that looks fast and isn't.",
      tone: "dark",
      context: "workplace",
      effect: "roast",
      length: "short",
      effectTouched: true,
    });
    expect(storage.getItem("sideways.draft.v1")).toContain("A car that looks fast");

    storage.setItem(
      "sideways.draft.v1",
      JSON.stringify({
        idea: "A thought restored from session storage.",
        tone: "warm",
        context: "family",
        effect: "think",
        length: "long",
        effectTouched: false,
      }),
    );
    hydrateDraft();
    expect(getGenerationState().draft).toMatchObject({
      idea: "A thought restored from session storage.",
      tone: "warm",
      context: "family",
      effect: "think",
      length: "long",
      effectTouched: false,
    });
  });

  it("publishes an error notice when the request fails", async () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", {
      localStorage: storage,
      location: { pathname: "/wall" },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ error: { code: "PROVIDER_ERROR", message: "Provider is down." } }),
          { status: 502, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await startGeneration(brief, []);
    const state = getGenerationState();

    expect(state.status).toBe("error");
    expect(state.errorMessage).toBe("Provider is down.");
    expect(state.notice?.kind).toBe("error");
    expect(state.notice?.message).toBe("Provider is down.");
  });
});
