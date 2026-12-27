"use client";

import { useSyncExternalStore } from "react";
import type { AgentResult } from "@/lib/agent/types";
import {
  HISTORY_LIMIT,
  clearHistoryStorage,
  comparisonFromHistory,
  loadHistory,
  makeHistoryEntry,
  saveHistory,
  type HistoryEntry,
} from "@/lib/history";
import {
  CONTEXT_IDS,
  EFFECT_IDS,
  LENGTH_IDS,
  TONE_IDS,
  type Context,
  type Effect,
  type ExpressionLength,
  type Tone,
} from "@/lib/domain/options";
import { truncate } from "@/lib/text";

export type GenerationStatus = "idle" | "loading" | "success" | "clarification" | "error";

export type DisplayResult = Pick<
  AgentResult,
  "status" | "summary" | "clarificationQuestion" | "comparisons"
>;

export interface Brief {
  idea: string;
  tone: Tone;
  context: Context;
  effect: Effect;
  length: ExpressionLength;
}

export interface GenerationDraft extends Brief {
  effectTouched: boolean;
}

export interface GenerationNotice {
  id: number;
  kind: "success" | "clarification" | "error";
  title: string;
  message: string;
}

export interface GenerationState {
  status: GenerationStatus;
  result: DisplayResult | null;
  errorMessage: string | null;
  traceMessage: string | null;
  activeBrief: Brief | null;
  lastBrief: Brief | null;
  notice: GenerationNotice | null;
  history: HistoryEntry[];
  draft: GenerationDraft;
}

interface ApiErrorPayload {
  error?: { code?: string; message?: string };
}

const LOADING_STEP_TYPES = new Set(["status", "tool_started", "finalizing"]);

const DEFAULT_DRAFT: GenerationDraft = {
  idea: "",
  tone: "funny",
  context: "everyday",
  effect: "laugh",
  length: "balanced",
  effectTouched: false,
};

const DRAFT_KEY = "sideways.draft.v1";

let state: GenerationState = {
  status: "idle",
  result: null,
  errorMessage: null,
  traceMessage: null,
  activeBrief: null,
  lastBrief: null,
  notice: null,
  history: [],
  draft: { ...DEFAULT_DRAFT },
};

let noticeSeq = 0;
const listeners = new Set<() => void>();

function updateState(patch: Partial<GenerationState>): void {
  state = { ...state, ...patch };
  for (const listener of Array.from(listeners)) {
    listener();
  }
}

export function subscribeGeneration(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGenerationState(): GenerationState {
  return state;
}

export function useGenerationState(): GenerationState {
  return useSyncExternalStore(subscribeGeneration, getGenerationState, getGenerationState);
}

class StreamFailure extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "StreamFailure";
    this.code = code;
  }
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  let event = "message";
  const data: string[] = [];
  for (const rawLine of block.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (data.length === 0) return null;
  return { event, data: data.join("\n") };
}

async function consumeSse(
  response: Response,
  onEvent: (event: string, data: unknown) => void,
): Promise<void> {
  if (!response.body) throw new StreamFailure("Nothing came back. Try again?");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const parsed = parseSseBlock(block);
        if (parsed) {
          let data: unknown;
          try {
            data = JSON.parse(parsed.data);
          } catch {
            throw new StreamFailure("The reply got scrambled. Try again?");
          }
          onEvent(parsed.event, data);
        }
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    const trailing = parseSseBlock(buffer);
    if (trailing) {
      try {
        onEvent(trailing.event, JSON.parse(trailing.data));
      } catch {
        // The result event is authoritative; an incomplete tail can be ignored.
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function formatError(error: unknown): string {
  if (error instanceof StreamFailure) return error.message;
  if (error instanceof Error && error.name !== "AbortError") return error.message;
  return "That one took a wrong turn. Try again?";
}

function makeSuccessNotice(agentResult: AgentResult, brief: Brief): GenerationNotice {
  const id = (noticeSeq += 1);
  if (agentResult.status === "clarification") {
    return {
      id,
      kind: "clarification",
      title: "One detail will sharpen this.",
      message:
        agentResult.clarificationQuestion?.trim() ||
        agentResult.summary ||
        "The brief needs one more concrete detail.",
    };
  }
  return {
    id,
    kind: "success",
    title:
      agentResult.comparisons.length === 1
        ? "Your line is ready."
        : "Your sideways lines are ready.",
    message: `“${truncate(brief.idea.trim(), 88)}”`,
  };
}

function makeErrorNotice(message: string): GenerationNotice {
  const id = (noticeSeq += 1);
  return {
    id,
    kind: "error",
    title: "That one took a wrong turn.",
    message,
  };
}

function isDraftValue<T extends string>(value: unknown, ids: readonly string[]): value is T {
  return typeof value === "string" && (ids as readonly string[]).includes(value);
}

export function hydrateDraft(): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    const value = parsed as Partial<GenerationDraft>;
    updateState({
      draft: {
        idea: typeof value.idea === "string" ? value.idea : state.draft.idea,
        tone: isDraftValue<Tone>(value.tone, TONE_IDS) ? value.tone : state.draft.tone,
        context: isDraftValue<Context>(value.context, CONTEXT_IDS)
          ? value.context
          : state.draft.context,
        effect: isDraftValue<Effect>(value.effect, EFFECT_IDS) ? value.effect : state.draft.effect,
        length: isDraftValue<ExpressionLength>(value.length, LENGTH_IDS)
          ? value.length
          : state.draft.length,
        effectTouched:
          typeof value.effectTouched === "boolean"
            ? value.effectTouched
            : state.draft.effectTouched,
      },
    });
  } catch {
    // Ignore unavailable or corrupted session storage.
  }
}

export function updateDraft(patch: Partial<GenerationDraft>): void {
  const draft = { ...state.draft, ...patch };
  updateState({ draft });
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    }
  } catch {
    // Session storage may be unavailable.
  }
}

export function hydrateHistory(): void {
  if (typeof window === "undefined") return;
  updateState({ history: loadHistory() });
}

export function removeHistoryEntry(id: string): void {
  const history = state.history.filter((entry) => entry.id !== id);
  saveHistory(history);
  updateState({ history });
}

export function clearHistoryEntries(): void {
  clearHistoryStorage();
  updateState({ history: [] });
}

export function showHistoryEntry(entry: HistoryEntry): void {
  const brief: Brief = {
    idea: entry.thought,
    tone: entry.tone,
    context: entry.context,
    effect: entry.effect,
    length: entry.length,
  };
  updateState({
    status: entry.status === "clarification" ? "clarification" : "success",
    result: {
      status: entry.status,
      summary: entry.summary,
      clarificationQuestion: null,
      comparisons: [
        comparisonFromHistory(entry.primary),
        ...entry.alternatives.map(comparisonFromHistory),
      ],
    },
    errorMessage: null,
    traceMessage: null,
    activeBrief: brief,
    lastBrief: brief,
    notice: null,
  });
}

export function dismissGenerationNotice(id?: number): void {
  if (!state.notice) return;
  if (id !== undefined && state.notice.id !== id) return;
  updateState({ notice: null });
}

/**
 * Starts a generation request in the client store. Navigation inside the app
 * does not abort this request, so the user can keep browsing. When the request
 * finishes, the store publishes a notice for the global toaster and saves the
 * result for the homepage to display when it mounts.
 */
export async function startGeneration(brief: Brief, avoid: string[]): Promise<void> {
  if (state.status === "loading") return;

  updateState({
    status: "loading",
    result: null,
    errorMessage: null,
    traceMessage: null,
    activeBrief: brief,
    lastBrief: brief,
    notice: null,
  });

  let receivedResult = false;
  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idea: brief.idea,
        tone: brief.tone,
        context: brief.context,
        effect: brief.effect,
        length: brief.length,
        avoid,
        variation: crypto.randomUUID(),
      }),
    });

    if (!response.ok) {
      let payload: ApiErrorPayload | null = null;
      try {
        payload = (await response.json()) as ApiErrorPayload;
      } catch {
        payload = null;
      }
      throw new StreamFailure(
        payload?.error?.message ?? "Couldn't get that one started. Try again?",
        payload?.error?.code,
      );
    }

    await consumeSse(response, (event, data) => {
      if (event === "trace") {
        const trace = data as { type?: string; message?: string };
        if (
          LOADING_STEP_TYPES.has(trace.type ?? "") &&
          typeof trace.message === "string" &&
          trace.message.trim()
        ) {
          updateState({ traceMessage: trace.message.trim() });
        }
        return;
      }
      if (event === "error") {
        const payload = data as ApiErrorPayload;
        throw new StreamFailure(payload.error?.message ?? "Generation failed.", payload.error?.code);
      }
      if (event === "result") {
        const agentResult = data as AgentResult;
        receivedResult = true;
        const historyEntry =
          agentResult.status === "clarification" || agentResult.comparisons.length === 0
            ? null
            : makeHistoryEntry({
                thought: brief.idea,
                tone: brief.tone,
                context: brief.context,
                effect: brief.effect,
                length: brief.length,
                status: agentResult.status,
                summary: agentResult.summary,
                comparisons: agentResult.comparisons,
              });
        const history = historyEntry
          ? [historyEntry, ...state.history].slice(0, HISTORY_LIMIT)
          : state.history;
        if (historyEntry) saveHistory(history);
        updateState({
          status: agentResult.status === "clarification" ? "clarification" : "success",
          result: {
            status: agentResult.status,
            summary: agentResult.summary,
            clarificationQuestion: agentResult.clarificationQuestion,
            comparisons: agentResult.comparisons,
          },
          errorMessage: null,
          traceMessage: null,
          notice: makeSuccessNotice(agentResult, brief),
          history,
        });
      }
    });

    if (!receivedResult) {
      throw new StreamFailure("Nothing came back. Try again?");
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return;
    const message = formatError(error);
    updateState({
      status: "error",
      result: null,
      errorMessage: message,
      traceMessage: null,
      notice: makeErrorNotice(message),
    });
  }
}
