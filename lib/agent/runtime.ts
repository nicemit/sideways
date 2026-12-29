import { RunBudget } from "@/lib/agent/budget";
import { sanitizeComparisonText } from "@/lib/agent/commentary";
import { redactToolArguments, rejectionCounts, summarizeToolResult } from "@/lib/agent/ledger";
import { buildFinalizerMessages, buildOrchestratorMessages } from "@/lib/agent/prompts";
import { finalizationSchema, toJsonSchema } from "@/lib/agent/schemas";
import { combineSignals } from "@/lib/agent/signals";
import type {
  AgentResult,
  AgentRuntimeOptions,
  AgentState,
  Candidate,
  ComparisonResult,
  Evaluation,
  AgentRunLedger,
  AgentToolLedgerEntry,
  FinalizationMode,
  StopReason,
  ToolResult,
  TraceEvent,
} from "@/lib/agent/types";
import { createAgentTools, getTool, toolSpecs } from "@/lib/agent/tools";
import { SidewaysError, toSidewaysError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ChatResult, ModelMessage } from "@/lib/model/types";
import { isNearDuplicate, truncate } from "@/lib/text";
import { z } from "zod";

const TOOL_START_MESSAGES: Record<string, string> = {
  analyze_intent: "Reading the brief for subtext",
  search_expressions: "Searching the expression library",
  explore_angles: "Exploring unexpected angles",
  generate_candidates: "Writing fresh comparisons",
  evaluate_candidates: "Judging the candidates",
  refine_candidates: "Sharpening the best lines",
};

const COMMENTARY_RECOVERY_MESSAGE =
  "Recovery gate: the previous generation or refinement was rejected because its text contained evaluator commentary. Make one clean regeneration attempt. Put only the finished comparison in text and keep any notes in explanation. If no clean line is possible, stop.";

const QUALITY_RECOVERY_MESSAGE =
  "Quality gate: generated or refined candidates are unevaluated. Call evaluate_candidates for the strongest generated candidates before finishing, or stop and let only eligible retrieved or already-evaluated results be selected.";

type FinalizationOutput = z.infer<typeof finalizationSchema>;

interface Finalized {
  status: AgentResult["status"];
  summary: string;
  clarificationQuestion: string | null;
  comparisons: ComparisonResult[];
  usedModel: boolean;
}

function createInitialState(request: AgentState["request"]): AgentState {
  return {
    request,
    intent: null,
    angles: [],
    candidates: new Map(),
    candidateOrder: [],
    evaluations: new Map(),
    retrieved: new Map(),
    toolsUsed: [],
    libraryMatches: 0,
    libraryTotal: 0,
    warnings: [],
    retrievalQueries: [],
    rejections: {},
    recoveryAttempts: { commentary: 0, quality: 0 },
  };
}

function defaultNewId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
}

function validationMessage(error: z.ZodError): string {
  return error.issues
    .slice(0, 6)
    .map((issue) => `${issue.path.join(".") || "arguments"}: ${issue.message}`)
    .join("; ");
}

function safeToolContent(value: unknown): string {
  const text = JSON.stringify(value);
  if (text.length <= 30_000) return text;
  return JSON.stringify({ ok: false, summary: "Tool result was too large and was truncated.", error: { code: "TOOL_RESULT_TOO_LARGE", message: "Use existing candidate ids and avoid repeating this call." } });
}

function scoreOf(evaluation: Evaluation | null | undefined): number {
  return evaluation?.weightedScore ?? -1;
}

function requiresEvaluation(candidate: Candidate): boolean {
  return candidate.source !== "retrieved";
}

function needsQualityGate(state: AgentState): boolean {
  const required = [...state.candidates.values()].filter(requiresEvaluation);
  return required.length > 0 && required.every((candidate) => !state.evaluations.has(candidate.id));
}

function comparisonFromCandidate(
  candidate: Candidate,
  evaluation: Evaluation | null,
  explanation: string,
): ComparisonResult | null {
  // Final output guard: commentary must never reach the API/UI through text.
  const sanitized = sanitizeComparisonText(candidate.text);
  if (!sanitized.safe) return null;
  return {
    id: candidate.id,
    text: sanitized.text,
    kind: candidate.kind,
    source: candidate.source,
    explanation: explanation.trim() || candidate.explanation,
    scores: evaluation?.scores ?? null,
    weightedScore: evaluation?.weightedScore ?? null,
    sourceExpression: candidate.sourceExpression,
    origin: candidate.sourceExpression?.origin ?? null,
  };
}

function fallbackSummary(state: AgentState): string {
  const subject = state.intent?.subject?.trim() || truncate(state.request.idea, 90);
  return `A sideways pass at ${subject}. Best one first.`;
}

export async function runAgent(options: AgentRuntimeOptions): Promise<AgentResult> {
  const startedAt = options.startedAt ?? Date.now();
  const budget = new RunBudget(options.limits, startedAt);
  const state = createInitialState(options.request);
  const tools = createAgentTools();
  const trace: TraceEvent[] = [];
  const warnings = state.warnings;
  const newId = options.newId ?? defaultNewId;
  const log = (options.log ?? logger).child({ component: "agent", runId: newId("run") });
  const emit = (event: Omit<TraceEvent, "at">) => {
    const full: TraceEvent = { ...event, at: Date.now() };
    trace.push(full);
    try {
      options.onEvent?.(full);
    } catch (error) {
      log.warn("Agent event listener threw", { error: error instanceof Error ? error.message : String(error) });
    }
  };

  const finalizationReserveMs = Math.min(30_000, Math.floor(options.limits.timeoutMs * 0.25));
  const deadlineController = new AbortController();
  const deadlineTimer = setTimeout(() => {
    deadlineController.abort(new DOMException("Agent deadline reached", "TimeoutError"));
  }, options.limits.timeoutMs);
  const runSignal = combineSignals([options.signal, deadlineController.signal]);

  const outerMessages: ModelMessage[] = buildOrchestratorMessages(options.request);
  const ledger: AgentRunLedger = {
    turns: [],
    toolCalls: [],
    recoveries: [],
    recoveryAttempts: { commentary: 0, quality: 0 },
    stopReason: "completed",
    finalization: "none",
    iterations: 0,
    modelCalls: 0,
    toolCallsCount: 0,
    durationMs: 0,
  };
  let providerFailure: unknown = null;
  let agentFinished = false;
  let stopReason: StopReason = "completed";
  let commentaryRejectionPending = false;
  let commentaryNudgeIssued = false;
  let qualityNudgeIssued = false;
  let nextTurnRecovery: "commentary" | "quality" | null = null;

  const canNudge = () =>
    budget.iterations < options.limits.maxIterations &&
    budget.modelCalls < options.limits.maxModelCalls &&
    budget.remainingMs() > finalizationReserveMs &&
    !runSignal.aborted;

  const noteRecovery = (kind: "commentary" | "quality", reason: string) => {
    state.recoveryAttempts[kind] += 1;
    nextTurnRecovery = kind;
    ledger.recoveries.push({ kind, iteration: budget.iterations, reason });
    emit({
      type: "recovery",
      message:
        kind === "commentary"
          ? "Requesting one clean regeneration after leaked commentary"
          : "Requesting evaluation of generated candidates",
    });
  };

  const finishLedger = (finalStopReason: StopReason, finalization: FinalizationMode): AgentRunLedger => ({
    ...ledger,
    recoveryAttempts: { ...state.recoveryAttempts },
    stopReason: finalStopReason,
    finalization,
    iterations: budget.iterations,
    modelCalls: budget.modelCalls,
    toolCallsCount: budget.toolCalls,
    durationMs: Date.now() - startedAt,
  });

  emit({ type: "status", message: "Reading the brief" });

  try {
    while (budget.iterations < options.limits.maxIterations) {
      if (options.signal?.aborted) {
        throw new SidewaysError("AGENT_TIMEOUT", "Client disconnected");
      }
      if (budget.isExpired()) {
        stopReason = "timeout";
        warnings.push("The agent reached its time limit.");
        emit({ type: "limit", message: "Stopping at the time limit" });
        break;
      }
      if (budget.remainingMs() <= finalizationReserveMs) {
        stopReason = "timeout";
        warnings.push("The agent stopped research to leave time for the final edit.");
        emit({ type: "limit", message: "Leaving time for the final edit" });
        break;
      }
      budget.startIteration();

      let response: ChatResult;
      try {
        budget.consumeModelCall();
        response = await options.model.chat({
          messages: outerMessages,
          tools: toolSpecs(tools),
          temperature: 0.45,
          maxTokens: 3_000,
          signal: runSignal,
        });
      } catch (error) {
        if (options.signal?.aborted) throw new SidewaysError("AGENT_TIMEOUT", "Client disconnected", { cause: error });
        if (deadlineController.signal.aborted) {
          providerFailure = new SidewaysError("AGENT_TIMEOUT", "The agent reached its time limit.", {
            cause: error,
          });
          stopReason = "timeout";
          warnings.push("The agent reached its time limit while planning.");
          emit({ type: "limit", message: "Stopping at the time limit" });
          break;
        }
        const sidewaysError = toSidewaysError(error, "PROVIDER_ERROR");
        if (sidewaysError.code === "AGENT_BUDGET_EXCEEDED") {
          stopReason = "model_call_limit";
          warnings.push("The agent reached its model-call limit.");
          emit({ type: "limit", message: "Stopping at the model-call limit" });
          break;
        }
        providerFailure = error;
        stopReason = "provider_failure";
        warnings.push(`The planning model failed: ${sidewaysError.publicMessage()}`);
        log.error("Agent planning call failed", {
          code: sidewaysError.code,
          error: sidewaysError.message,
        });
        emit({ type: "limit", message: "The agent could not continue planning; finalizing what it has" });
        break;
      }

      const turnRecovery = nextTurnRecovery;
      nextTurnRecovery = null;
      const turnEntry = {
        iteration: budget.iterations,
        selectedTools: response.toolCalls.map((call) => call.name),
        toolCalls: response.toolCalls.length,
        deferredForObservation: 0,
        recovery: turnRecovery,
      };
      ledger.turns.push(turnEntry);

      if (response.toolCalls.length === 0) {
        if (commentaryRejectionPending && !commentaryNudgeIssued && canNudge()) {
          noteRecovery("commentary", "leaked_commentary");
          commentaryNudgeIssued = true;
          commentaryRejectionPending = false;
          outerMessages.push({ role: "system", content: COMMENTARY_RECOVERY_MESSAGE });
          continue;
        }
        if (needsQualityGate(state) && !qualityNudgeIssued && canNudge()) {
          noteRecovery("quality", "unevaluated_generated_candidates");
          qualityNudgeIssued = true;
          outerMessages.push({ role: "system", content: QUALITY_RECOVERY_MESSAGE });
          continue;
        }
        agentFinished = true;
        stopReason = "completed";
        break;
      }

      outerMessages.push({
        role: "assistant",
        content: response.content,
        toolCalls: response.toolCalls,
      });

      let executedInTurn = false;
      let limitReported = false;

      for (const call of response.toolCalls) {
        if (budget.toolCalls >= options.limits.maxToolCalls) {
          if (!limitReported) {
            emit({ type: "limit", message: "Stopping at the tool-call limit" });
            warnings.push("The agent reached its tool-call limit.");
            limitReported = true;
          }
          stopReason = "tool_call_limit";
          const limited: ToolResult = {
            ok: false,
            summary: "Tool-call limit reached; use the work already done and finish.",
            error: { code: "TOOL_CALL_LIMIT", message: "No further tools can be called in this run." },
          };
          outerMessages.push({
            role: "tool",
            toolCallId: call.id,
            toolName: call.name,
            content: safeToolContent(limited),
          });
          ledger.toolCalls.push({
            iteration: budget.iterations,
            tool: call.name,
            arguments: { notExecuted: true, argumentLength: call.argumentsJson.length },
            outcome: "error",
            durationMs: 0,
            summary: "Tool-call limit reached.",
            errorCode: "TOOL_CALL_LIMIT",
          });
          continue;
        }

        if (executedInTurn) {
          const deferred: ToolResult = {
            ok: false,
            summary: "Tool call deferred until the next observation step.",
            error: {
              code: "TOOL_CALL_DEFERRED",
              message:
                "Only the first tool call in a turn is executed. Re-issue this call after observing the first tool result if it is still needed.",
            },
          };
          outerMessages.push({
            role: "tool",
            toolCallId: call.id,
            toolName: call.name,
            content: safeToolContent(deferred),
          });
          ledger.toolCalls.push({
            iteration: budget.iterations,
            tool: call.name,
            arguments: { deferred: true, argumentLength: call.argumentsJson.length },
            outcome: "deferred",
            durationMs: 0,
            summary: "Deferred until after the first tool result is observed.",
            errorCode: "TOOL_CALL_DEFERRED",
          });
          turnEntry.deferredForObservation += 1;
          emit({ type: "tool_deferred", tool: call.name, message: "Deferred to the next step" });
          continue;
        }

        executedInTurn = true;
        budget.consumeToolCall();
        if (!state.toolsUsed.includes(call.name)) state.toolsUsed.push(call.name);
        emit({
          type: "tool_started",
          tool: call.name,
          message: TOOL_START_MESSAGES[call.name] ?? `Running ${call.name}`,
        });

        const tool = getTool(tools, call.name);
        const toolStartedAt = Date.now();
        let result: ToolResult = {
          ok: false,
          summary: "The tool did not run.",
          error: { code: "TOOL_FAILED", message: "The tool did not run." },
        };
        let ledgerArguments: Record<string, unknown> = { argumentLength: call.argumentsJson.length };

        if (call.name === "generate_candidates" || call.name === "refine_candidates") {
          if (commentaryRejectionPending) commentaryRejectionPending = false;
        }

        if (!tool) {
          ledgerArguments = { toolKnown: false };
          result = {
            ok: false,
            summary: `Unknown tool: ${call.name}`,
            error: {
              code: "UNKNOWN_TOOL",
              message: `No tool named "${call.name}". Available tools: ${tools.map((entry) => entry.name).join(", ")}.`,
            },
          };
        } else {
          let parsedArgs: unknown;
          let argsValid = false;
          try {
            const raw = JSON.parse(call.argumentsJson || "{}");
            const parsed = tool.parameters.safeParse(raw);
            if (!parsed.success) {
              log.warn("Rejected invalid tool arguments", {
                tool: call.name,
                issues: validationMessage(parsed.error),
              });
              ledgerArguments = { invalid: true, argumentLength: call.argumentsJson.length };
              result = {
                ok: false,
                summary: "The tool call had invalid arguments.",
                error: { code: "INVALID_TOOL_ARGUMENTS", message: validationMessage(parsed.error) },
              };
            } else {
              parsedArgs = parsed.data;
              ledgerArguments = redactToolArguments(parsed.data as Record<string, unknown>);
              argsValid = true;
            }
          } catch (error) {
            log.warn("Rejected malformed tool arguments", {
              tool: call.name,
              error: error instanceof Error ? error.message : String(error),
            });
            ledgerArguments = { malformed: true, argumentLength: call.argumentsJson.length };
            result = {
              ok: false,
              summary: "The tool call arguments were not valid JSON.",
              error: {
                code: "INVALID_TOOL_ARGUMENTS",
                message: `Could not parse tool arguments: ${error instanceof Error ? error.message : String(error)}`,
              },
            };
          }

          if (argsValid) {
            const toolController = new AbortController();
            const toolSignal = combineSignals([runSignal, toolController.signal]);
            const timeoutMs = Math.max(1, Math.min(options.limits.toolTimeoutMs, budget.remainingMs()));
            let timer: ReturnType<typeof setTimeout> | undefined;
            const timeoutPromise = new Promise<never>((_resolve, reject) => {
              timer = setTimeout(() => {
                toolController.abort(new DOMException("Tool timed out", "TimeoutError"));
                reject(new SidewaysError("TOOL_TIMEOUT", `Tool ${call.name} timed out after ${timeoutMs}ms`));
              }, timeoutMs);
            });

            try {
              const toolContext = {
                state,
                budget,
                signal: toolSignal,
                log: log.child({ tool: call.name }),
                retrieval: options.retrieval,
                model: options.model,
                completeJson: async <T>(request: {
                  schemaName: string;
                  schema: z.ZodType<T>;
                  schemaJson: Record<string, unknown>;
                  messages: ModelMessage[];
                  temperature?: number;
                  maxTokens?: number;
                }) => {
                  budget.consumeModelCall();
                  return options.model.json<T>({ ...request, signal: toolSignal });
                },
                newId,
                emit,
              };
              result = await Promise.race([tool.execute(parsedArgs, toolContext), timeoutPromise]);
              if (result === undefined) {
                result = { ok: true, summary: "Tool completed without a summary." };
              }
            } catch (error) {
              if (options.signal?.aborted) throw new SidewaysError("AGENT_TIMEOUT", "Client disconnected", { cause: error });
              const sidewaysError = toSidewaysError(error, "TOOL_FAILED");
              const timedOut = sidewaysError.code === "TOOL_TIMEOUT" || toolController.signal.aborted;
              const budgetExceeded = sidewaysError.code === "AGENT_BUDGET_EXCEEDED";
              if (budgetExceeded) {
                stopReason = "model_call_limit";
                warnings.push("The agent reached its model-call limit.");
              }
              result = {
                ok: false,
                summary: timedOut
                  ? `The ${call.name.replaceAll("_", " ")} step timed out.`
                  : budgetExceeded
                    ? "The agent reached its model-call limit."
                    : `The ${call.name.replaceAll("_", " ")} step failed.`,
                error: {
                  code: timedOut ? "TOOL_TIMEOUT" : budgetExceeded ? "MODEL_CALL_LIMIT" : sidewaysError.code,
                  message: sidewaysError.expose
                    ? truncate(sidewaysError.message, 500)
                    : "This step failed internally. Try a different approach or finish with the existing candidates.",
                },
              };
              if (timedOut || budgetExceeded) {
                warnings.push(result.summary);
                emit({ type: "limit", message: result.summary });
              }
              log.warn("Tool execution failed", {
                tool: call.name,
                code: sidewaysError.code,
                error: sidewaysError.message,
                durationMs: Date.now() - toolStartedAt,
              });
            } finally {
              if (timer) clearTimeout(timer);
              toolController.abort();
            }
          }
        }

        outerMessages.push({
          role: "tool",
          toolCallId: call.id,
          toolName: call.name,
          content: safeToolContent(result),
        });

        const counts = rejectionCounts(result);
        if (counts) {
          for (const [reason, count] of Object.entries(counts)) {
            state.rejections[reason] = (state.rejections[reason] ?? 0) + count;
          }
          if (counts.leaked_commentary) commentaryRejectionPending = true;
        }

        if (
          !result.ok &&
          result.error &&
          ["PROVIDER_BAD_RESPONSE", "TOOL_TIMEOUT", "TOOL_FAILED", "DATABASE_UNAVAILABLE"].includes(result.error.code)
        ) {
          warnings.push(`The ${call.name.replaceAll("_", " ")} step did not finish; the run continued with the material it had.`);
        }

        const durationMs = Date.now() - toolStartedAt;
        const toolLedger: AgentToolLedgerEntry = {
          iteration: budget.iterations,
          tool: call.name,
          arguments: ledgerArguments,
          outcome: result.ok ? "ok" : "error",
          durationMs,
          summary: summarizeToolResult(call.name, result),
          ...(result.error?.code ? { errorCode: result.error.code } : {}),
          ...(counts ? { rejections: counts } : {}),
          ...(turnRecovery ? { recovery: turnRecovery } : {}),
        };
        ledger.toolCalls.push(toolLedger);

        emit({
          type: result.ok ? "tool_finished" : "tool_failed",
          tool: call.name,
          message: truncate(result.summary, 180),
          meta: { durationMs, ...(result.meta ?? {}) },
        });
        log.debug("Tool completed", {
          tool: call.name,
          ok: result.ok,
          durationMs,
          candidates: state.candidates.size,
          stopReason,
        });
      }

      if (budget.toolCalls >= options.limits.maxToolCalls) {
        if (stopReason !== "tool_call_limit") {
          stopReason = "tool_call_limit";
          warnings.push("The agent reached its tool-call limit.");
          emit({ type: "limit", message: "Stopping at the tool-call limit" });
        }
        break;
      }
      if (budget.modelCalls >= options.limits.maxModelCalls) {
        stopReason = "model_call_limit";
        warnings.push("The agent reached its model-call limit.");
        emit({ type: "limit", message: "Stopping at the model-call limit" });
        break;
      }
      if (budget.isExpired() || budget.remainingMs() <= finalizationReserveMs) {
        stopReason = "timeout";
        warnings.push("The agent stopped research to leave time for the final edit.");
        emit({ type: "limit", message: "Leaving time for the final edit" });
        break;
      }
    }

    if (!agentFinished && stopReason === "completed" && budget.iterations >= options.limits.maxIterations) {
      stopReason = "iteration_limit";
      warnings.push("The agent reached its iteration limit.");
      emit({ type: "limit", message: "Stopping at the iteration limit" });
    }
    if (deadlineController.signal.aborted && stopReason !== "timeout") {
      stopReason = "timeout";
      warnings.push("The agent reached its time limit.");
    }

    if (options.signal?.aborted) {
      throw new SidewaysError("AGENT_TIMEOUT", "Client disconnected");
    }

    if (state.candidates.size === 0) {
      if (state.intent?.clarificationNeeded) {
        emit({ type: "finalizing", message: "The brief needs one detail" });
        stopReason = "clarification";
        const result: AgentResult = {
          status: "clarification",
          summary: "One detail will make these comparisons much sharper.",
          clarificationQuestion:
            state.intent.clarificationQuestion ||
            "Could you add one concrete detail about the person or situation?",
          comparisons: [],
          meta: buildMeta(state, budget, options, startedAt, warnings, stopReason, "none"),
          trace,
          ledger: finishLedger(stopReason, "none"),
        };
        emit({ type: "completed", message: "Ready" });
        return result;
      }
      if (providerFailure) throw providerFailure;
      throw new SidewaysError(
        "NO_RESULTS",
        "The agent finished without producing candidates.",
        { details: { toolsUsed: state.toolsUsed } },
      );
    }

    emit({ type: "finalizing", message: "Choosing the strongest lines" });
    const finalized = await finalizeResult({
      state,
      budget,
      runSignal,
      options,
      log,
      warnings,
      providerFailure,
    });

    const finalization: FinalizationMode = finalized.usedModel ? "model" : "fallback";
    const result: AgentResult = {
      status: finalized.status,
      summary: finalized.summary,
      clarificationQuestion: finalized.clarificationQuestion,
      comparisons: finalized.comparisons,
      meta: buildMeta(state, budget, options, startedAt, warnings, stopReason, finalization),
      trace,
      ledger: finishLedger(stopReason, finalization),
    };
    emit({ type: "completed", message: "Ready" });
    return result;
  } finally {
    clearTimeout(deadlineTimer);
  }
}

function buildMeta(
  state: AgentState,
  budget: RunBudget,
  options: AgentRuntimeOptions,
  startedAt: number,
  warnings: string[],
  stopReason: StopReason,
  finalization: FinalizationMode,
): AgentResult["meta"] {
  return {
    model: options.model.modelId,
    embeddingModel: options.model.embeddingModelId,
    iterations: budget.iterations,
    toolCalls: budget.toolCalls,
    modelCalls: budget.modelCalls,
    durationMs: Date.now() - startedAt,
    toolsUsed: state.toolsUsed,
    candidateCount: state.candidates.size,
    evaluatedCount: state.evaluations.size,
    libraryMatches: state.libraryMatches,
    libraryTotal: state.libraryTotal,
    warnings: [...new Set(warnings)].slice(0, 8),
    stopReason,
    finalization,
  };
}

function candidatePool(state: AgentState): Array<{ candidate: Candidate; evaluation: Evaluation | null }> {
  return [...state.candidates.values()]
    .map((candidate) => ({ candidate, evaluation: state.evaluations.get(candidate.id) ?? null }))
    .sort((a, b) => {
      const scoreDifference = scoreOf(b.evaluation) - scoreOf(a.evaluation);
      if (scoreDifference !== 0) return scoreDifference;
      return b.candidate.createdAt - a.candidate.createdAt;
    });
}

function isAvoided(text: string, avoid: string[]): boolean {
  return avoid.some((item) => isNearDuplicate(text, item, 0.8));
}

function selectFallback(state: AgentState, maxResults: number): ComparisonResult[] {
  const pool = candidatePool(state).filter(
    ({ candidate, evaluation }) =>
      !isAvoided(candidate.text, state.request.avoid) && (!requiresEvaluation(candidate) || Boolean(evaluation)),
  );
  const chosen: Candidate[] = [];
  for (const { candidate } of pool) {
    if (chosen.some((other) => isNearDuplicate(candidate.text, other.text, 0.75))) continue;
    chosen.push(candidate);
    if (chosen.length >= maxResults) break;
  }
  return chosen
    .map((candidate) =>
      comparisonFromCandidate(
        candidate,
        state.evaluations.get(candidate.id) ?? null,
        candidate.explanation,
      ),
    )
    .filter((comparison): comparison is ComparisonResult => comparison !== null);
}

function normalizeFinalSelection(
  state: AgentState,
  output: FinalizationOutput | null,
  maxResults: number,
): ComparisonResult[] {
  const pool = candidatePool(state);
  const hasNonReject = pool.some(({ evaluation }) => evaluation && evaluation.verdict !== "reject");
  const selected: Array<{ candidate: Candidate; explanation: string; evaluation: Evaluation | null }> = [];
  const seen = new Set<string>();

  if (output) {
    for (const selection of output.selections) {
      const candidate = state.candidates.get(selection.candidateId);
      if (!candidate || seen.has(candidate.id)) continue;
      const evaluation = state.evaluations.get(candidate.id) ?? null;
      if (requiresEvaluation(candidate) && !evaluation) continue;
      if (hasNonReject && evaluation?.verdict === "reject") continue;
      if (isAvoided(candidate.text, state.request.avoid)) continue;
      if (selected.some((item) => isNearDuplicate(candidate.text, item.candidate.text, 0.75))) continue;
      seen.add(candidate.id);
      selected.push({ candidate, explanation: selection.explanation, evaluation });
    }
  }

  if (selected.length === 0) {
    return selectFallback(state, maxResults);
  }

  const comparisons = selected
    .sort((a, b) => scoreOf(b.evaluation) - scoreOf(a.evaluation))
    .slice(0, maxResults)
    .map(({ candidate, evaluation, explanation }) => comparisonFromCandidate(candidate, evaluation, explanation))
    .filter((comparison): comparison is ComparisonResult => comparison !== null);

  return comparisons.length > 0 ? comparisons : selectFallback(state, maxResults);
}

async function finalizeResult(input: {
  state: AgentState;
  budget: RunBudget;
  runSignal: AbortSignal;
  options: AgentRuntimeOptions;
  log: typeof logger;
  warnings: string[];
  providerFailure: unknown;
}): Promise<Finalized> {
  const { state, budget, runSignal, options, log, warnings } = input;
  const maxResults = Math.min(1, options.limits.maxResults);
  const pool = candidatePool(state).slice(0, 24);
  let output: FinalizationOutput | null = null;
  let usedModel = false;
  let finalizationError: unknown = null;

  if (!runSignal.aborted) {
    try {
      budget.consumeModelCall();
      const messages = buildFinalizerMessages({
        request: state.request,
        intent: state.intent,
        candidates: pool,
        maxResults,
      });
      output = await options.model.json<FinalizationOutput>({
        schemaName: "final_comparison_set",
        schema: finalizationSchema,
        schemaJson: toJsonSchema(finalizationSchema),
        messages,
        temperature: 0.35,
        maxTokens: 4_000,
        signal: runSignal,
      });
      usedModel = true;
    } catch (error) {
      finalizationError = error;
      if (options.signal?.aborted) {
        throw new SidewaysError("AGENT_TIMEOUT", "Client disconnected", { cause: error });
      }
      const sidewaysError = toSidewaysError(error, "PROVIDER_ERROR");
      log.warn("Finalizer model call failed; using deterministic selection", {
        code: sidewaysError.code,
        error: sidewaysError.message,
      });
      warnings.push("The final editing pass was unavailable; results were ranked from the candidate pool.");
    }
  } else {
    warnings.push("The run hit its time limit before the final editing pass.");
  }

  let comparisons = normalizeFinalSelection(state, output, maxResults);
  if (comparisons.length === 0) {
    comparisons = selectFallback(state, maxResults);
  }
  if (comparisons.length === 0) {
    throw new SidewaysError("NO_RESULTS", "No eligible comparison survived the final checks.", {
      details: { finalizationError: finalizationError instanceof Error ? finalizationError.message : undefined },
    });
  }

  const status: AgentResult["status"] = usedModel && !input.providerFailure ? "ok" : "partial";
  return {
    status,
    summary: output?.summary?.trim() || fallbackSummary(state),
    clarificationQuestion: null,
    comparisons,
    usedModel,
  };
}
