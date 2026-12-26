"use client";

import { ComparisonLine } from "@/components/comparison-line";
import { Dropdown, type DropdownOption } from "@/components/dropdown";
import { History } from "@/components/history";
import { Inspiration } from "@/components/inspiration";
import { WheelMark } from "@/components/wheel-mark";
import type { AgentResult } from "@/lib/agent/types";
import { buildGenerationMarkdown, buildSkillMarkdown } from "@/lib/export";
import {
  HISTORY_LIMIT,
  clearHistoryStorage,
  comparisonFromHistory,
  loadHistory,
  makeHistoryEntry,
  saveHistory,
  type HistoryEntry,
} from "@/lib/history";
import { INSPIRATION_ITEMS } from "@/lib/inspiration";
import {
  CONTEXTS,
  EFFECTS,
  LENGTHS,
  LENGTH_BY_ID,
  TONES,
  defaultEffectForTone,
  type Context,
  type Effect,
  type ExpressionLength,
  type Tone,
} from "@/lib/domain/options";
import { ArrowRight, Download, RefreshCw } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Status = "idle" | "loading" | "success" | "clarification" | "error";

type DisplayResult = Pick<
  AgentResult,
  "status" | "summary" | "clarificationQuestion" | "comparisons"
>;

interface Brief {
  idea: string;
  tone: Tone;
  context: Context;
  effect: Effect;
  length: ExpressionLength;
}

type ExampleBrief = Omit<Brief, "length">;

interface ApiErrorPayload {
  error?: { code?: string; message?: string };
}

const TONE_OPTIONS: DropdownOption[] = TONES.map((tone) => ({ value: tone.id, label: tone.label }));
const CONTEXT_OPTIONS: DropdownOption[] = CONTEXTS.map((context) => ({
  value: context.id,
  label: context.label,
}));
const EFFECT_OPTIONS: DropdownOption[] = EFFECTS.map((effect) => ({ value: effect.id, label: effect.label }));

const EXAMPLES: Array<{ label: string; brief: ExampleBrief }> = [
  {
    label: "the overpromiser",
    brief: {
      idea: "A car that looks fast and absolutely isn't. Make it sound like a disappointed test drive.",
      tone: "sarcastic",
      context: "everyday",
      effect: "roast",
    },
  },
  {
    label: "the meeting machine",
    brief: {
      idea: "A colleague who schedules meetings to plan other meetings.",
      tone: "sarcastic",
      context: "workplace",
      effect: "laugh",
    },
  },
  {
    label: "the group project",
    brief: {
      idea: "The feeling of being the only person who read the assignment in a group project.",
      tone: "funny",
      context: "everyday",
      effect: "laugh",
    },
  },
];

const LOADING_STEP_TYPES = new Set(["status", "tool_started", "finalizing"]);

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

export function Generator() {
  const [idea, setIdea] = useState("");
  const [tone, setTone] = useState<Tone>("funny");
  const [length, setLength] = useState<ExpressionLength>("balanced");
  const [context, setContext] = useState<Context>("everyday");
  const [effect, setEffect] = useState<Effect>(() => defaultEffectForTone("funny"));
  const [effectTouched, setEffectTouched] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<DisplayResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [lastBrief, setLastBrief] = useState<Brief | null>(null);
  const [activeBrief, setActiveBrief] = useState<Brief | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formFocused, setFormFocused] = useState(false);
  const [traceMessage, setTraceMessage] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const historyRef = useRef<HistoryEntry[]>(history);
  const [historyReady, setHistoryReady] = useState(false);
  const [resultsRoot] = useState<HTMLElement | null>(() =>
    typeof document === "undefined" ? null : document.getElementById("results-root"),
  );

  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);
  const exportMenuRef = useRef<HTMLDetailsElement | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loading = status === "loading";
  const comparisons = result?.comparisons ?? [];
  const exportEntry =
    activeBrief && comparisons.length > 0
      ? makeHistoryEntry({
          thought: activeBrief.idea,
          tone: activeBrief.tone,
          context: activeBrief.context,
          effect: activeBrief.effect,
          length: activeBrief.length,
          status: result?.status ?? "ok",
          summary: result?.summary ?? "",
          comparisons,
        })
      : null;
  const exportMarkdown = exportEntry ? buildGenerationMarkdown(exportEntry) : "";
  const exportSkillMarkdown = exportEntry ? buildSkillMarkdown(exportEntry) : "";

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setHistoryReady(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => {
      const narrow = window.matchMedia("(max-width: 900px)").matches;
      resultsRef.current?.scrollIntoView({
        behavior: "smooth",
        block: narrow ? "start" : "nearest",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!copiedId) return;
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      setCopiedId(null);
      setToast(null);
    }, 1_800);
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [copiedId]);

  async function copyText(
    text: string,
    id: string,
    successMessage = "Copied. Go on then.",
  ) {
    let succeeded = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        succeeded = true;
      }
    } catch {
      succeeded = false;
    }
    if (!succeeded) {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus();
      area.select();
      try {
        succeeded = document.execCommand("copy");
      } catch {
        succeeded = false;
      }
      area.remove();
    }
    if (succeeded) {
      setCopiedId(id);
      setToast(successMessage);
    } else {
      setToast("Could not copy. Select it manually.");
      setCopiedId(null);
    }
  }

  function recordHistory(brief: Brief, agentResult: AgentResult) {
    if (agentResult.status === "clarification" || agentResult.comparisons.length === 0) {
      return;
    }

    const entry = makeHistoryEntry({
      thought: brief.idea,
      tone: brief.tone,
      context: brief.context,
      effect: brief.effect,
      length: brief.length,
      status: agentResult.status,
      summary: agentResult.summary,
      comparisons: agentResult.comparisons,
    });
    if (!entry) return;

    const next = [entry, ...historyRef.current].slice(0, HISTORY_LIMIT);
    historyRef.current = next;
    setHistory(next);
    saveHistory(next);
  }

  function deleteHistoryEntry(id: string) {
    const next = historyRef.current.filter((entry) => entry.id !== id);
    historyRef.current = next;
    setHistory(next);
    saveHistory(next);
  }

  function clearHistory() {
    if (!window.confirm("Clear all saved generations?")) return;
    historyRef.current = [];
    setHistory([]);
    clearHistoryStorage();
    setCopiedId("history-clear");
    setToast("History cleared.");
  }

  function restoreHistory(entry: HistoryEntry) {
    if (loading) return;

    const brief: Brief = {
      idea: entry.thought,
      tone: entry.tone,
      context: entry.context,
      effect: entry.effect,
      length: entry.length,
    };

    setIdea(entry.thought);
    setTone(entry.tone);
    setContext(entry.context);
    setEffect(entry.effect);
    setLength(entry.length);
    setEffectTouched(true);
    setFieldError(null);
    setErrorMessage(null);
    setActiveBrief(brief);
    setLastBrief(brief);
    setResult({
      status: entry.status,
      summary: entry.summary,
      clarificationQuestion: null,
      comparisons: [
        comparisonFromHistory(entry.primary),
        ...entry.alternatives.map(comparisonFromHistory),
      ],
    });
    setStatus(entry.status === "clarification" ? "clarification" : "success");
  }

  function closeExportMenu() {
    if (exportMenuRef.current) exportMenuRef.current.open = false;
  }

  function copyMarkdown() {
    if (!exportMarkdown) return;
    void copyText(exportMarkdown, "export-markdown", "Markdown copied.");
    closeExportMenu();
  }

  function copySkill() {
    if (!exportSkillMarkdown) return;
    void copyText(exportSkillMarkdown, "export-skill", "Sideways skill copied (SKILL.md).");
    closeExportMenu();
  }

  function downloadSkill() {
    if (!exportSkillMarkdown) return;

    const blob = new Blob([exportSkillMarkdown], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "SKILL.md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);

    setCopiedId("export-download");
    setToast("Sideways skill downloaded (SKILL.md).");
    closeExportMenu();
  }

  async function runGeneration(mode: "new" | "regenerate", overrides: Partial<Brief> = {}) {
    if (loading) return;

    const base: Brief =
      mode === "regenerate" && lastBrief
        ? { ...lastBrief, length }
        : { idea: idea.trim(), tone, context, effect, length };
    const brief: Brief = { ...base, ...overrides };

    if (brief.idea.length < 8) {
      setFieldError("Give us a bit more to chew on — at least 8 characters.");
      textareaRef.current?.focus();
      return;
    }
    if (brief.idea.length > 600) {
      setFieldError("That is a lot. Trim it under 600 characters.");
      textareaRef.current?.focus();
      return;
    }

    const avoid =
      mode === "regenerate" && result
        ? result.comparisons.map((comparison) => comparison.text).slice(0, 20)
        : [];

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setFieldError(null);
    setErrorMessage(null);
    setResult(null);
    setTraceMessage(null);
    setStatus("loading");
    setActiveBrief(brief);
    setLastBrief(brief);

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
        signal: controller.signal,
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
            setTraceMessage(trace.message.trim());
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
          setResult(agentResult);
          setStatus(agentResult.status === "clarification" ? "clarification" : "success");
          recordHistory(brief, agentResult);
        }
      });

      if (!receivedResult) {
        throw new StreamFailure("Nothing came back. Try again?");
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setErrorMessage(formatError(error));
      setStatus("error");
    }
  }

  function startNew(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runGeneration("new");
  }

  function chooseTone(nextTone: Tone) {
    setTone(nextTone);
    if (!effectTouched) setEffect(defaultEffectForTone(nextTone));
  }

  function tryAnotherTone(nextTone: Tone) {
    if (loading || nextTone === (activeBrief?.tone ?? tone)) return;
    const nextEffect = defaultEffectForTone(nextTone);
    setTone(nextTone);
    setEffect(nextEffect);
    setEffectTouched(false);
    void runGeneration("regenerate", { tone: nextTone, effect: nextEffect });
  }

  function applyExample(brief: ExampleBrief) {
    setIdea(brief.idea);
    setTone(brief.tone);
    setContext(brief.context);
    setEffect(brief.effect);
    setEffectTouched(false);
    setFieldError(null);
    textareaRef.current?.focus();
  }

  function editBrief() {
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    textareaRef.current?.focus({ preventScroll: true });
  }

  function startFromThought(text: string) {
    if (loading) return;
    setIdea(text);
    setFieldError(null);
    void runGeneration("new", { idea: text, tone, context, effect, length });
  }

  return (
    <>
      <form
        className="generator"
        onSubmit={startNew}
        noValidate
        onFocusCapture={() => setFormFocused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setFormFocused(false);
          }
        }}
      >
        <div className="prompt-panel">
          <div className="prompt-head">
            <label className="prompt-label" htmlFor="idea">
              <WheelMark className="prompt-wheel" size={13} />
              Jot it down
            </label>
            <span className="prompt-hint">one line is plenty</span>
          </div>
          <textarea
            id="idea"
            ref={textareaRef}
            className="prompt-input"
            placeholder="A person, a feeling, a very specific Tuesday…"
            value={idea}
            maxLength={600}
            onChange={(event) => {
              setIdea(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? "idea-error" : undefined}
            disabled={loading}
          />
          {fieldError ? (
            <p className="field-error" id="idea-error" role="alert">
              {fieldError}
            </p>
          ) : null}

          <div className="prompt-controls">
            <div className="tone-picker">
              <span className="control-label" id="tone-label">
                Tone
              </span>
              <Dropdown
                value={tone}
                options={TONE_OPTIONS}
                onChange={(value) => chooseTone(value as Tone)}
                labelledBy="tone-label"
                disabled={loading}
              />
            </div>
            <div className="length-picker">
              <div className="length-label-row">
                <span className="control-label" id="length-label">
                  Length
                </span>
                <span className="length-hint">{LENGTH_BY_ID[length].description}</span>
              </div>
              <div
                className="length-options"
                role="group"
                aria-labelledby="length-label"
              >
                {LENGTHS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`length-option${length === option.id ? " is-selected" : ""}`}
                    aria-pressed={length === option.id}
                    title={option.description}
                    onClick={() => setLength(option.id)}
                    disabled={loading}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <button type="submit" className="find-button" disabled={loading}>
              {loading ? "Thinking…" : "Find the words"}
              {loading ? null : <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </div>

          <details className="more-options">
            <summary>
              More options <span>setting &amp; effect</span>
            </summary>
            <div className="more-options-body">
              <div className="mini-field">
                <span className="control-label" id="context-label">
                  Setting
                </span>
                <Dropdown
                  value={context}
                  options={CONTEXT_OPTIONS}
                  onChange={(value) => setContext(value as Context)}
                  labelledBy="context-label"
                  disabled={loading}
                />
              </div>
              <div className="mini-field">
                <span className="control-label" id="effect-label">
                  Effect
                </span>
                <Dropdown
                  value={effect}
                  options={EFFECT_OPTIONS}
                  onChange={(value) => {
                    setEffect(value as Effect);
                    setEffectTouched(true);
                  }}
                  labelledBy="effect-label"
                  disabled={loading}
                />
              </div>
            </div>
          </details>
        </div>

        <div className="examples" aria-label="Example prompts">
          <span className="examples-label">Start from:</span>
          {EXAMPLES.map((example) => (
            <button
              key={example.label}
              type="button"
              className="example-link"
              onClick={() => applyExample(example.brief)}
              disabled={loading}
            >
              {example.label}
            </button>
          ))}
        </div>
      </form>

      <Inspiration
        items={INSPIRATION_ITEMS}
        onSelect={startFromThought}
        disabled={loading}
        quiet={formFocused}
      />

      <History
        entries={history}
        ready={historyReady}
        disabled={loading}
        onRestore={restoreHistory}
        onDelete={deleteHistoryEntry}
        onClear={clearHistory}
      />

      {status !== "idle" && resultsRoot
        ? createPortal(
            <section className="results" id="results" ref={resultsRef}>
              <p className="sr-only" role="status">
                {status === "loading"
                  ? "Generating comparisons. This can take up to a minute."
                  : status === "success"
                    ? `${comparisons.length} comparisons ready.`
                    : status === "error"
                      ? "Generation failed."
                      : status === "clarification"
                        ? "A little more detail is needed."
                        : ""}
              </p>

              {loading ? (
                <div className="waiting" aria-hidden="true">
                  <WheelMark className="waiting-mark" size={25} />
                  <p>{traceMessage ?? "Thinking it through…"}</p>
                  <div className="waiting-progress">
                    <span />
                  </div>
                </div>
              ) : null}

              {status === "error" ? (
                <div className="notice" role="alert">
                  <h2>That one took a wrong turn.</h2>
                  <p>{errorMessage ?? "No result came back. Try again?"}</p>
                  <div className="notice-actions">
                    {lastBrief ? (
                      <button
                        type="button"
                        className="find-button find-button-small"
                        onClick={() => void runGeneration("regenerate")}
                      >
                        <RefreshCw size={14} aria-hidden="true" /> Try again
                      </button>
                    ) : null}
                    <button type="button" className="text-action" onClick={editBrief}>
                      Rework the thought
                    </button>
                  </div>
                </div>
              ) : null}

              {status === "clarification" && result ? (
                <div className="notice">
                  <h2>I need a bit more to go on.</h2>
                  <p>{result.clarificationQuestion ?? result.summary}</p>
                  <div className="notice-actions">
                    <button type="button" className="find-button find-button-small" onClick={editBrief}>
                      Let me add that
                    </button>
                  </div>
                </div>
              ) : null}

              {status === "success" && result ? (
                comparisons.length > 0 ? (
                  <>
                    <div className="results-head">
                      <p className="results-note">
                        {comparisons.length === 1 ? "The one." : "The one, and a few others."}
                      </p>
                      <div className="results-actions">
                        <div className="retone">
                          <span id="retone-label">Try it as</span>
                          <Dropdown
                            value={activeBrief?.tone ?? tone}
                            options={TONE_OPTIONS}
                            onChange={(value) => tryAnotherTone(value as Tone)}
                            labelledBy="retone-label"
                            disabled={loading}
                          />
                        </div>
                        <button
                          type="button"
                          className="again-button"
                          onClick={() => void runGeneration("regenerate")}
                        >
                          <RefreshCw size={13} aria-hidden="true" /> Again
                        </button>
                        {exportEntry ? (
                          <details className="export-menu" ref={exportMenuRef}>
                            <summary className="export-trigger">
                              <Download size={12} aria-hidden="true" /> Export
                            </summary>
                            <div className="export-actions">
                              <button
                                type="button"
                                className="export-action"
                                onClick={copyMarkdown}
                              >
                                Copy as Markdown
                              </button>
                              <button
                                type="button"
                                className="export-action"
                                onClick={copySkill}
                              >
                                Copy Sideways skill
                              </button>
                              <button
                                type="button"
                                className="export-action"
                                onClick={downloadSkill}
                              >
                                Download Sideways skill
                              </button>
                            </div>
                          </details>
                        ) : null}
                      </div>
                    </div>

                    <ol className="result-list">
                      {comparisons.map((comparison, index) => (
                        <Fragment key={comparison.id}>
                          {index === 1 ? (
                            <li className="alternatives-label" aria-hidden="true">
                              or, also
                            </li>
                          ) : null}
                          <ComparisonLine
                            comparison={comparison}
                            index={index}
                            copied={copiedId === comparison.id}
                            onCopy={() => void copyText(comparison.text, comparison.id)}
                          />
                        </Fragment>
                      ))}
                    </ol>
                  </>
                ) : (
                  <div className="notice">
                    <h2>Nothing worth keeping this time.</h2>
                    <p>The detour went nowhere useful. Try the thought from another angle?</p>
                    <div className="notice-actions">
                      <button
                        type="button"
                        className="find-button find-button-small"
                        onClick={() => void runGeneration("regenerate")}
                      >
                        <RefreshCw size={14} aria-hidden="true" /> Try again
                      </button>
                      <button type="button" className="text-action" onClick={editBrief}>
                        Rework the thought
                      </button>
                    </div>
                  </div>
                )
              ) : null}
            </section>,
            resultsRoot,
          )
        : null}

      <div className={`toast${toast ? " is-visible" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </>
  );
}
