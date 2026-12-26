import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComparisonResult } from "@/lib/agent/types";
import {
  HISTORY_LIMIT,
  clearHistoryStorage,
  comparisonFromHistory,
  historyTitle,
  loadHistory,
  makeHistoryEntry,
  relativeTime,
  saveHistory,
} from "@/lib/history";
import { historyEntryFixture, memoryStorage } from "@/tests/helpers/history";

const comparisons: ComparisonResult[] = [
  {
    id: "cand_1",
    text: "His quick question is a tab you cannot close.",
    kind: "simile",
    source: "generated",
    explanation: "It turns a small request into an expanding obligation.",
    scores: null,
    weightedScore: null,
    sourceExpression: null,
    origin: null,
  },
  {
    id: "cand_2",
    text: "He's a calendar with a pulse and no respect for yours.",
    kind: "metaphor",
    source: "generated",
    explanation: "It makes an ordinary schedule feel predatory.",
    scores: null,
    weightedScore: null,
    sourceExpression: null,
    origin: null,
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("generation history", () => {
  it("creates a history entry with the primary, alternatives and rationale", () => {
    const entry = makeHistoryEntry({
      thought: "A colleague who schedules meetings about meetings.",
      tone: "sarcastic",
      context: "workplace",
      effect: "laugh",
      length: "short",
      status: "ok",
      summary: "A few lines about meetings.",
      comparisons,
    });

    expect(entry).not.toBeNull();
    expect(entry!.thought).toBe("A colleague who schedules meetings about meetings.");
    expect(entry!.primary.text).toBe(comparisons[0]!.text);
    expect(entry!.alternatives).toHaveLength(1);
    expect(entry!.rationale).toBe(comparisons[0]!.explanation);
    expect(entry!.length).toBe("short");
    expect(comparisonFromHistory(entry!.primary).text).toBe(comparisons[0]!.text);
  });

  it("stores history under the versioned key and keeps the latest 50", () => {
    const { data, storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    const entries = Array.from({ length: HISTORY_LIMIT + 5 }, (_, index) =>
      historyEntryFixture({ id: `hist_${index}` }),
    );

    expect(saveHistory(entries)).toBe(true);
    expect(data.has("sideways.history.v1")).toBe(true);
    expect(loadHistory()).toHaveLength(HISTORY_LIMIT);
    expect(loadHistory()[0]!.id).toBe("hist_0");
  });

  it("clears stored history", () => {
    const { data, storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    saveHistory([historyEntryFixture()]);
    expect(data.has("sideways.history.v1")).toBe(true);
    clearHistoryStorage();
    expect(data.has("sideways.history.v1")).toBe(false);
  });

  it("fails closed for invalid or unavailable storage", () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    storage.setItem("sideways.history.v1", "{not json");
    expect(loadHistory()).toEqual([]);

    storage.setItem("sideways.history.v1", JSON.stringify([{ id: "broken" }]));
    expect(loadHistory()).toEqual([]);

    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("storage unavailable");
        },
        setItem: () => {
          throw new Error("storage unavailable");
        },
        removeItem: () => {
          throw new Error("storage unavailable");
        },
      },
    });
    expect(loadHistory()).toEqual([]);
    expect(saveHistory([historyEntryFixture()])).toBe(false);
  });

  it("derives compact titles and relative timestamps", () => {
    expect(historyTitle("A thought that ends with punctuation.")).toBe(
      "A thought that ends with punctuation",
    );
    expect(relativeTime(1_000_000, 1_000_000 + 20_000)).toBe("just now");
    expect(relativeTime(1_000_000, 1_000_000 + 5 * 60_000)).toBe("5m ago");
    expect(relativeTime(1_000_000, 1_000_000 + 3 * 60 * 60_000)).toBe("3h ago");
  });
});
