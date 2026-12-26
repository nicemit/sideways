import type { AgentLimits } from "@/lib/config";
import type { GenerateRequest } from "@/lib/api/schemas";
import type {
  ComparisonKind,
  Context,
  Effect,
  GenerationSource,
  Tone,
} from "@/lib/domain/options";
import type { RetrievedExpression } from "@/lib/retrieval/types";

export type AgentStatus = "ok" | "partial" | "clarification";

export interface AgentRequest extends GenerateRequest {
  tone: Tone;
  context: Context;
  effect: Effect;
  avoid: string[];
  variation: string;
}

export interface IntentAnalysis {
  summary: string;
  subject: string;
  literalMeaning: string;
  desiredEffect: string;
  emotionalCore: string;
  toneGuidance: string;
  themes: string[];
  searchQueries: string[];
  avoidCliches: string[];
  clarificationNeeded: boolean;
  clarificationQuestion: string;
}

export interface CreativeAngle {
  id: string;
  domain: string;
  vehicle: string;
  rationale: string;
  exampleSetup: string;
  createdAt: number;
}

export interface Candidate {
  id: string;
  text: string;
  kind: ComparisonKind;
  explanation: string;
  source: GenerationSource;
  sourceExpressionId: string | null;
  sourceExpression: {
    id: string;
    text: string;
    attribution: string | null;
    origin: string;
  } | null;
  angle: string | null;
  refinementOf: string | null;
  changeNote: string | null;
  createdAt: number;
}

export interface EvaluationScores {
  relevance: number;
  originality: number;
  humor: number;
  toneFit: number;
  naturalness: number;
  overall: number;
}

export interface Evaluation {
  candidateId: string;
  scores: EvaluationScores;
  weightedScore: number;
  verdict: "keep" | "refine" | "reject";
  rationale: string;
  revisionHint: string;
  repetition: { similarTo: string; score: number } | null;
  evaluatedAt: number;
}

export interface ComparisonResult {
  id: string;
  text: string;
  kind: ComparisonKind;
  source: GenerationSource;
  explanation: string;
  scores: EvaluationScores | null;
  weightedScore: number | null;
  sourceExpression: Candidate["sourceExpression"];
  origin: string | null;
}

export interface AgentMeta {
  model: string;
  embeddingModel: string;
  iterations: number;
  toolCalls: number;
  modelCalls: number;
  durationMs: number;
  toolsUsed: string[];
  candidateCount: number;
  evaluatedCount: number;
  libraryMatches: number;
  libraryTotal: number;
  warnings: string[];
  stopReason: StopReason;
  finalization: FinalizationMode;
}

export type TraceEventType =
  | "status"
  | "tool_started"
  | "tool_finished"
  | "tool_failed"
  | "tool_deferred"
  | "recovery"
  | "limit"
  | "finalizing"
  | "completed";

export type StopReason =
  | "completed"
  | "iteration_limit"
  | "tool_call_limit"
  | "model_call_limit"
  | "timeout"
  | "provider_failure"
  | "clarification";

export type FinalizationMode = "model" | "fallback" | "none";

export interface AgentTurnLedgerEntry {
  iteration: number;
  selectedTools: string[];
  toolCalls: number;
  deferredForObservation: number;
  recovery: "commentary" | "quality" | null;
}

export interface AgentToolLedgerEntry {
  iteration: number;
  tool: string;
  /** Redacted, validated arguments. Never contains raw user prose. */
  arguments: Record<string, unknown>;
  outcome: "ok" | "error" | "deferred";
  durationMs: number;
  summary: string;
  errorCode?: string;
  /** Rejection counts by reason; rejected text is intentionally not stored. */
  rejections?: Record<string, number>;
  recovery?: "commentary" | "quality";
}

export interface AgentRecoveryLedgerEntry {
  kind: "commentary" | "quality";
  iteration: number;
  reason: string;
}

export interface AgentRunLedger {
  turns: AgentTurnLedgerEntry[];
  toolCalls: AgentToolLedgerEntry[];
  recoveries: AgentRecoveryLedgerEntry[];
  recoveryAttempts: { commentary: number; quality: number };
  stopReason: StopReason;
  finalization: FinalizationMode;
  iterations: number;
  modelCalls: number;
  toolCallsCount: number;
  durationMs: number;
}

export interface TraceEvent {
  type: TraceEventType;
  message: string;
  at: number;
  tool?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface AgentResult {
  status: AgentStatus;
  summary: string;
  clarificationQuestion: string | null;
  comparisons: ComparisonResult[];
  meta: AgentMeta;
  trace: TraceEvent[];
  ledger: AgentRunLedger;
}

export interface AgentRuntimeOptions {
  request: AgentRequest;
  model: import("@/lib/model/types").ModelProvider;
  retrieval: import("@/lib/retrieval/service").RetrievalService | null;
  limits: AgentLimits;
  signal?: AbortSignal;
  onEvent?: (event: TraceEvent) => void;
  newId?: (prefix: string) => string;
  startedAt?: number;
  log?: typeof import("@/lib/logger").logger;
}

export interface AgentState {
  request: AgentRequest;
  intent: IntentAnalysis | null;
  angles: CreativeAngle[];
  candidates: Map<string, Candidate>;
  candidateOrder: string[];
  evaluations: Map<string, Evaluation>;
  retrieved: Map<string, RetrievedExpression>;
  toolsUsed: string[];
  libraryMatches: number;
  libraryTotal: number;
  warnings: string[];
  retrievalQueries: string[];
  rejections: Record<string, number>;
  recoveryAttempts: { commentary: number; quality: number };
}

export interface ToolResult {
  ok: boolean;
  summary: string;
  data?: unknown;
  error?: { code: string; message: string };
  meta?: Record<string, string | number | boolean>;
}

export interface AgentTool {
  name: string;
  description: string;
  parameters: import("zod").ZodType<Record<string, unknown>>;
  execute(args: unknown, context: ToolContext): Promise<ToolResult>;
}

export interface CompleteJsonOptions<T> {
  schemaName: string;
  schema: import("zod").ZodType<T>;
  schemaJson: Record<string, unknown>;
  messages: import("@/lib/model/types").ModelMessage[];
  temperature?: number;
  maxTokens?: number;
}

export interface ToolContext {
  state: AgentState;
  budget: import("@/lib/agent/budget").RunBudget;
  signal: AbortSignal;
  log: typeof import("@/lib/logger").logger;
  retrieval: import("@/lib/retrieval/service").RetrievalService | null;
  model: import("@/lib/model/types").ModelProvider;
  completeJson<T>(options: CompleteJsonOptions<T>): Promise<T>;
  newId(prefix: string): string;
  emit(event: Omit<TraceEvent, "at">): void;
}
