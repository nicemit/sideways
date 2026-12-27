"use client";

import Link from "next/link";
import { ComparisonLine } from "@/components/comparison-line";
import { Dropdown, type DropdownOption } from "@/components/dropdown";
import { History } from "@/components/history";
import { Inspiration } from "@/components/inspiration";
import { WheelMark } from "@/components/wheel-mark";
import { buildGenerationMarkdown, buildSkillMarkdown } from "@/lib/export";
import {
  clearHistoryEntries,
  hydrateDraft,
  hydrateHistory,
  removeHistoryEntry,
  showHistoryEntry,
  startGeneration,
  updateDraft,
  useGenerationState,
  type Brief,
} from "@/lib/generation-store";
import { makeHistoryEntry, type HistoryEntry } from "@/lib/history";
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
  type Tone,
} from "@/lib/domain/options";
import { ArrowRight, Download, RefreshCw } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const TONE_OPTIONS: DropdownOption[] = TONES.map((tone) => ({ value: tone.id, label: tone.label }));
const CONTEXT_OPTIONS: DropdownOption[] = CONTEXTS.map((context) => ({
  value: context.id,
  label: context.label,
}));
const EFFECT_OPTIONS: DropdownOption[] = EFFECTS.map((effect) => ({ value: effect.id, label: effect.label }));

export function Generator() {
  const generation = useGenerationState();
  const {
    status,
    result,
    errorMessage,
    traceMessage,
    activeBrief,
    lastBrief,
    history,
    draft,
  } = generation;
  const { idea, tone, context, effect, length, effectTouched } = draft;
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [formFocused, setFormFocused] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [resultsRoot, setResultsRoot] = useState<HTMLElement | null>(null);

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
    const timer = window.setTimeout(() => {
      setResultsRoot(document.getElementById("results-root"));
      hydrateDraft();
      hydrateHistory();
      setHistoryReady(true);
    }, 0);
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

  function deleteHistoryEntry(id: string) {
    removeHistoryEntry(id);
  }

  function clearHistory() {
    if (!window.confirm("Clear all saved generations?")) return;
    clearHistoryEntries();
    setCopiedId("history-clear");
    setToast("History cleared.");
  }

  function restoreHistory(entry: HistoryEntry) {
    if (loading) return;
    updateDraft({
      idea: entry.thought,
      tone: entry.tone,
      context: entry.context,
      effect: entry.effect,
      length: entry.length,
      effectTouched: true,
    });
    setFieldError(null);
    showHistoryEntry(entry);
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

    setFieldError(null);
    await startGeneration(brief, avoid);
  }

  function startNew(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void runGeneration("new");
  }

  function chooseTone(nextTone: Tone) {
    if (effectTouched) {
      updateDraft({ tone: nextTone });
    } else {
      updateDraft({ tone: nextTone, effect: defaultEffectForTone(nextTone) });
    }
  }

  function tryAnotherTone(nextTone: Tone) {
    if (loading || nextTone === (activeBrief?.tone ?? tone)) return;
    const nextEffect = defaultEffectForTone(nextTone);
    updateDraft({ tone: nextTone, effect: nextEffect, effectTouched: false });
    void runGeneration("regenerate", { tone: nextTone, effect: nextEffect });
  }

  function editBrief() {
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    textareaRef.current?.focus({ preventScroll: true });
  }

  function startFromThought(text: string) {
    if (loading) return;
    updateDraft({ idea: text });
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
              updateDraft({ idea: event.target.value });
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
                    onClick={() => updateDraft({ length: option.id })}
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

          <p className="prompt-privacy">
            A successful run shares its top line and your thought anonymously on{" "}
            <Link href="/wall">the wall</Link>. Please leave out names and private details.
          </p>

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
                  onChange={(value) => updateDraft({ context: value as Context })}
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
                    updateDraft({ effect: value as Effect, effectTouched: true });
                  }}
                  labelledBy="effect-label"
                  disabled={loading}
                />
              </div>
            </div>
          </details>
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
                <>
                  <div className="waiting" aria-hidden="true">
                    <WheelMark className="waiting-mark" size={25} />
                    <p>{traceMessage ?? "Thinking it through…"}</p>
                    <div className="waiting-progress">
                      <span />
                    </div>
                  </div>
                  <p className="waiting-note">
                    You can keep browsing while this runs. Read{" "}
                    <Link href="/how-it-works">how it works</Link> or{" "}
                    <Link href="/why">why I made this</Link>. We&apos;ll notify you when
                    your lines are ready.
                  </p>
                </>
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
