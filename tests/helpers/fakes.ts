import type { AgentLimits } from "@/lib/config";
import type { AgentRequest } from "@/lib/agent/types";
import type {
  ChatRequest,
  ChatResult,
  EmbeddingRequest,
  JsonRequest,
  ModelProvider,
  ToolCall,
} from "@/lib/model/types";
import type {
  ExpressionRepository,
  ExpressionRecord,
  LexicalHit,
  SemanticHit,
} from "@/lib/retrieval/types";

type ChatScript = ChatResult | Error | ((request: ChatRequest) => Promise<ChatResult>);
type JsonResponder = (request: JsonRequest<unknown>) => unknown | Promise<unknown>;

export class FakeModelProvider implements ModelProvider {
  readonly providerName = "fake";
  readonly modelId = "fake/test-model";
  readonly embeddingModelId = "fake/test-embedding";
  readonly embeddingDimensions = 1536;
  chatQueue: ChatScript[] = [];
  jsonResponders = new Map<string, JsonResponder>();
  chatCalls: ChatRequest[] = [];
  liveChatCalls: ChatRequest[] = [];
  jsonCalls: JsonRequest<unknown>[] = [];
  embedCalls: EmbeddingRequest[] = [];

  async chat(request: ChatRequest): Promise<ChatResult> {
    this.liveChatCalls.push(request);
    this.chatCalls.push({
      ...request,
      messages: request.messages.map((message) => ({
        ...message,
        ...(message.toolCalls ? { toolCalls: message.toolCalls.map((call) => ({ ...call })) } : {}),
      })),
    });
    const script = this.chatQueue.shift();
    if (!script) throw new Error(`No chat response queued for call ${this.chatCalls.length}`);
    if (script instanceof Error) throw script;
    if (typeof script === "function") return script(request);
    return script;
  }

  async json<T>(request: JsonRequest<T>): Promise<T> {
    this.jsonCalls.push(request as JsonRequest<unknown>);
    const responder = this.jsonResponders.get(request.schemaName);
    if (!responder) throw new Error(`No JSON responder for ${request.schemaName}`);
    const value = await responder(request as JsonRequest<unknown>);
    if (value instanceof Error) throw value;
    return request.schema.parse(value);
  }

  async embed(request: EmbeddingRequest): Promise<number[][]> {
    this.embedCalls.push(request);
    return request.input.map(() => {
      const vector = new Array<number>(this.embeddingDimensions).fill(0);
      vector[0] = 1;
      return vector;
    });
  }

  jsonFor(name: string, responder: JsonResponder): this {
    this.jsonResponders.set(name, responder);
    return this;
  }
}

let callCounter = 0;

export function toolCall(name: string, args: Record<string, unknown>, id?: string): ToolCall {
  callCounter += 1;
  return {
    id: id ?? `call_${callCounter}`,
    name,
    argumentsJson: JSON.stringify(args),
  };
}

export function chatToolCalls(toolCalls: ToolCall[], content = ""): ChatResult {
  return { content, toolCalls, finishReason: "tool_calls" };
}

export function chatStop(content = "Done."): ChatResult {
  return { content, toolCalls: [], finishReason: "stop" };
}

export function sequentialIds(): (prefix: string) => string {
  const counts = new Map<string, number>();
  return (prefix) => {
    const next = (counts.get(prefix) ?? 0) + 1;
    counts.set(prefix, next);
    return `${prefix}_${next}`;
  };
}

export function makeRequest(overrides: Partial<AgentRequest> = {}): AgentRequest {
  return {
    idea: "Describe someone who works extremely hard but never gets promoted. Make it darkly funny.",
    tone: "dark",
    context: "workplace",
    effect: "laugh",
    length: "balanced",
    avoid: [],
    variation: "test-run",
    ...overrides,
  };
}

export function makeLimits(overrides: Partial<AgentLimits> = {}): AgentLimits {
  return {
    maxIterations: 8,
    maxToolCalls: 12,
    maxModelCalls: 18,
    timeoutMs: 10_000,
    toolTimeoutMs: 3_000,
    maxResults: 5,
    ...overrides,
  };
}

export function sampleExpression(overrides: Partial<ExpressionRecord> = {}): ExpressionRecord {
  return {
    id: overrides.id ?? "expr_1",
    text: "He is a lighthouse in meetings: visible from every angle, useful from none.",
    kind: "metaphor",
    meaning: "A conspicuous presence that provides no guidance.",
    origin: "authored",
    attribution: null,
    toneTags: ["sarcastic"],
    contextTags: ["workplace"],
    themes: ["meetings"],
    usageNote: null,
    usageCount: 0,
    ...overrides,
  };
}

export class FakeExpressionRepository implements ExpressionRepository {
  countValue = 1;
  lexical: LexicalHit[] = [];
  semantic: SemanticHit[] = [];
  failLexical: Error | null = null;
  failSemantic: Error | null = null;
  lexicalCalls: Array<{ query: string; limit: number }> = [];
  semanticCalls: Array<{ embedding: number[]; limit: number; model: string }> = [];

  async count(): Promise<number> {
    return this.countValue;
  }

  async searchLexical(query: string, limit: number): Promise<LexicalHit[]> {
    this.lexicalCalls.push({ query, limit });
    if (this.failLexical) throw this.failLexical;
    return this.lexical;
  }

  async searchSemantic(embedding: number[], limit: number, model: string): Promise<SemanticHit[]> {
    this.semanticCalls.push({ embedding, limit, model });
    if (this.failSemantic) throw this.failSemantic;
    return this.semantic;
  }
}

export function parseCandidateIdsFromFinalizer(prompt: string): string[] {
  const ids: string[] = [];
  const pattern = /^\d+\. id=(\S+)/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(prompt)) !== null) {
    if (!ids.includes(match[1]!)) ids.push(match[1]!);
  }
  return ids;
}

export function parseCandidateIdsFromEvaluator(prompt: string): string[] {
  const ids: string[] = [];
  const pattern = /id=([a-z]+_\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(prompt)) !== null) {
    if (!ids.includes(match[1]!)) ids.push(match[1]!);
  }
  return ids;
}

export function makeState(request = makeRequest()): import("@/lib/agent/types").AgentState {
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

export const silentLogger: import("@/lib/logger").Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => silentLogger,
};

export function candidateRecord(
  id: string,
  text: string,
  overrides: Partial<import("@/lib/agent/types").Candidate> = {},
): import("@/lib/agent/types").Candidate {
  return {
    id,
    text,
    kind: "metaphor",
    explanation: "A working explanation.",
    source: "generated",
    sourceExpressionId: null,
    sourceExpression: null,
    angle: null,
    refinementOf: null,
    changeNote: null,
    createdAt: Date.now(),
    ...overrides,
  };
}
