import type { z } from "zod";

export type ModelRole = "system" | "user" | "assistant" | "tool";

export interface ToolCall {
  id: string;
  name: string;
  /** Raw JSON string as returned by the provider. Parsed and validated by the runtime. */
  argumentsJson: string;
}

export interface ModelMessage {
  role: ModelRole;
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: ToolCall[];
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  messages: ModelMessage[];
  tools?: ToolSpec[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResult {
  content: string;
  toolCalls: ToolCall[];
  finishReason: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
}

export interface JsonRequest<T> {
  schemaName: string;
  schema: z.ZodType<T>;
  schemaJson: Record<string, unknown>;
  messages: ModelMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface EmbeddingRequest {
  input: string[];
  signal?: AbortSignal;
}

export interface ModelProvider {
  readonly providerName: string;
  readonly modelId: string;
  readonly embeddingModelId: string;
  readonly embeddingDimensions: number;
  chat(request: ChatRequest): Promise<ChatResult>;
  json<T>(request: JsonRequest<T>): Promise<T>;
  embed(request: EmbeddingRequest): Promise<number[][]>;
}
