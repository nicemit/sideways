import type { HistoryEntry } from "@/lib/history";

export function historyEntryFixture(
  overrides: Partial<HistoryEntry> = {},
): HistoryEntry {
  return {
    id: "hist_1",
    thought:
      "The colleague who says quick question and then ruins your entire afternoon.",
    tone: "sarcastic",
    context: "workplace",
    effect: "laugh",
    length: "balanced",
    primary: {
      id: "cand_1",
      text: "His quick question is a tab you cannot close.",
      kind: "simile",
      source: "generated",
      explanation:
        "It turns a small request into a familiar feeling of being pulled into something that keeps expanding.",
    },
    alternatives: [
      {
        id: "cand_2",
        text: "He's a calendar with a pulse and no respect for yours.",
        kind: "metaphor",
        source: "generated",
        explanation:
          "It makes an ordinary schedule feel predatory without losing the workplace detail.",
      },
    ],
    rationale:
      "It turns a small request into a familiar feeling of being pulled into something that keeps expanding.",
    status: "ok",
    summary: "A few ways to describe the meeting.",
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

export function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    storage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
      clear: () => data.clear(),
      key: () => null,
      length: 0,
    },
  };
}
