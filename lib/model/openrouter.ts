import type { ServerConfig } from "@/lib/config";
import { logger } from "@/lib/logger";
import { SidewaysError } from "@/lib/errors";
import type {
  ChatRequest,
  ChatResult,
  EmbeddingRequest,
  JsonRequest,
  ModelMessage,
  ModelProvider,
  ToolCall,
} from "@/lib/model/types";

const MAX_RETRIES = 2;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function combinedSignal(parent: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, timeoutMs);
  const onParentAbort = () => controller.abort(parent?.reason);
  if (parent) {
    if (parent.aborted) onParentAbort();
    else parent.addEventListener("abort", onParentAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParentAbort);
    },
    didTimeout: () => timedOut,
  };
}

function extractErrorMessage(json: unknown): string {
  if (!json || typeof json !== "object") return "Unknown provider error";
  const record = json as Record<string, unknown>;
  const error = record.error;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message;
    if (typeof message === "string") return message;
  }
  if (typeof record.message === "string") return record.message;
  return "Unknown provider error";
}

function mapHttpError(status: number, message: string): SidewaysError {
  if (status === 401 || status === 403) {
    return new SidewaysError("PROVIDER_AUTH", `OpenRouter authentication failed: ${message}`, { status: 502 });
  }
  if (status === 429) {
    return new SidewaysError("PROVIDER_RATE_LIMIT", `OpenRouter rate limit: ${message}`, { status: 503 });
  }
  if (status === 408 || status === 504) {
    return new SidewaysError("PROVIDER_TIMEOUT", `OpenRouter timed out: ${message}`, { status: 504 });
  }
  return new SidewaysError("PROVIDER_ERROR", `OpenRouter request failed (${status}): ${message}`, { status: 502 });
}

function toOpenRouterMessages(messages: ModelMessage[]): unknown[] {
  return messages.map((message) => {
    if (message.role === "assistant") {
      return {
        role: "assistant",
        content: message.content || null,
        ...(message.toolCalls && message.toolCalls.length > 0
          ? {
              tool_calls: message.toolCalls.map((call) => ({
                id: call.id,
                type: "function",
                function: { name: call.name, arguments: call.argumentsJson },
              })),
            }
          : {}),
      };
    }
    if (message.role === "tool") {
      return {
        role: "tool",
        tool_call_id: message.toolCallId,
        content: message.content,
      };
    }
    return { role: message.role, content: message.content };
  });
}

function parseJsonContent(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) throw new Error("Empty model response");
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced?.[1]?.trim() ?? trimmed;
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Model response was not valid JSON");
  }
}

function normalizeToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  const calls: ToolCall[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const fn = record.function as Record<string, unknown> | undefined;
    if (!fn || typeof fn.name !== "string") continue;
    const args = fn.arguments;
    calls.push({
      id: typeof record.id === "string" ? record.id : `call_${calls.length}_${Date.now()}`,
      name: fn.name,
      argumentsJson:
        typeof args === "string" ? args : args === undefined || args === null ? "{}" : JSON.stringify(args),
    });
  }
  return calls;
}

export class OpenRouterProvider implements ModelProvider {
  readonly providerName = "openrouter";
  readonly modelId: string;
  readonly embeddingModelId: string;
  readonly embeddingDimensions: number;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly appName: string;
  private readonly appUrl?: string;
  private readonly reasoningEffort?: "low" | "medium" | "high" | "none";
  private readonly requestTimeoutMs: number;
  private readonly log = logger.child({ component: "openrouter" });

  constructor(config: ServerConfig, apiKey: string) {
    this.apiKey = apiKey;
    this.modelId = config.openrouter.model;
    this.baseUrl = config.openrouter.baseUrl;
    this.appName = config.openrouter.appName;
    this.appUrl = config.openrouter.appUrl;
    this.reasoningEffort = config.openrouter.reasoningEffort;
    this.embeddingModelId = config.openrouter.embeddingModel;
    this.embeddingDimensions = config.openrouter.embeddingDimensions;
    this.requestTimeoutMs = config.openrouter.requestTimeoutMs;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      "X-Title": this.appName,
    };
    if (this.appUrl) headers["HTTP-Referer"] = this.appUrl;
    return headers;
  }

  private async post(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      const timeout = combinedSignal(signal, this.requestTimeoutMs);
      const startedAt = Date.now();
      try {
        const response = await fetch(`${this.baseUrl}${path}`, {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify(body),
          signal: timeout.signal,
        });
        const text = await response.text();
        let json: unknown = null;
        if (text) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }
        if (!response.ok) {
          const message = extractErrorMessage(json) || text.slice(0, 300) || response.statusText;
          const error = mapHttpError(response.status, message);
          if (RETRYABLE_STATUS.has(response.status) && attempt < MAX_RETRIES) {
            lastError = error;
            const retryAfter = Number(response.headers.get("retry-after"));
            const delayMs = Number.isFinite(retryAfter)
              ? Math.min(5_000, Math.max(0, retryAfter * 1_000))
              : 400 * 2 ** attempt + Math.random() * 200;
            this.log.warn("Retrying OpenRouter request", {
              path,
              status: response.status,
              attempt: attempt + 1,
              delayMs: Math.round(delayMs),
            });
            await sleep(delayMs, signal);
            continue;
          }
          throw error;
        }
        if (json === null) {
          throw new SidewaysError("PROVIDER_BAD_RESPONSE", "OpenRouter returned a non-JSON response", {
            status: 502,
          });
        }
        this.log.debug("OpenRouter request completed", {
          path,
          status: response.status,
          durationMs: Date.now() - startedAt,
          attempt,
        });
        return json;
      } catch (error) {
        if (timeout.didTimeout() || (signal?.aborted && error instanceof DOMException)) {
          throw new SidewaysError("PROVIDER_TIMEOUT", `OpenRouter request timed out after ${this.requestTimeoutMs}ms`, {
            status: 504,
            cause: error,
          });
        }
        // HTTP failures were already classified (and retried, if appropriate)
        // inside the response branch above. Do not retry a semantic 4xx by
        // treating its public 502 status as a provider outage.
        if (error instanceof SidewaysError) throw error;
        lastError = error;
        if (attempt < MAX_RETRIES) {
          this.log.warn("Network error calling OpenRouter; retrying", {
            path,
            attempt: attempt + 1,
            error: error instanceof Error ? error.message : String(error),
          });
          await sleep(400 * 2 ** attempt + Math.random() * 200, signal);
          continue;
        }
        throw new SidewaysError("PROVIDER_ERROR", "Could not reach OpenRouter", { status: 502, cause: error });
      } finally {
        timeout.cleanup();
      }
    }
    throw lastError instanceof SidewaysError
      ? lastError
      : new SidewaysError("PROVIDER_ERROR", "OpenRouter request failed", { status: 502, cause: lastError });
  }

  async chat(request: ChatRequest): Promise<ChatResult> {
    const body: Record<string, unknown> = {
      model: this.modelId,
      messages: toOpenRouterMessages(request.messages),
      // Only route to providers that actually support the requested tools.
      provider: { require_parameters: true },
      ...(request.tools && request.tools.length > 0
        ? {
            tools: request.tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            })),
            tool_choice: "auto",
            parallel_tool_calls: false,
          }
        : {}),
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      ...(this.reasoningEffort ? { reasoning: { effort: this.reasoningEffort } } : {}),
    };
    const json = (await this.post("/chat/completions", body, request.signal)) as Record<string, unknown>;
    const choices = json.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      throw new SidewaysError("PROVIDER_BAD_RESPONSE", "OpenRouter returned no choices", { status: 502 });
    }
    const choice = choices[0] as Record<string, unknown>;
    const message = choice.message as Record<string, unknown> | undefined;
    if (!message) {
      throw new SidewaysError("PROVIDER_BAD_RESPONSE", "OpenRouter response did not include a message", {
        status: 502,
      });
    }
    const usage = json.usage as Record<string, unknown> | undefined;
    return {
      content: typeof message.content === "string" ? message.content : "",
      toolCalls: normalizeToolCalls(message.tool_calls),
      finishReason: typeof choice.finish_reason === "string" ? choice.finish_reason : "unknown",
      usage: usage
        ? {
            promptTokens: typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : undefined,
            completionTokens: typeof usage.completion_tokens === "number" ? usage.completion_tokens : undefined,
            totalTokens: typeof usage.total_tokens === "number" ? usage.total_tokens : undefined,
          }
        : undefined,
    };
  }

  async json<T>(request: JsonRequest<T>): Promise<T> {
    const schemaPrompt: ModelMessage = {
      role: "system",
      content: [
        "Return exactly one JSON object. Do not use markdown fences and do not add commentary.",
        `The object must validate against this JSON Schema (named "${request.schemaName}"):`,
        JSON.stringify(request.schemaJson),
      ].join("\n"),
    };
    const baseMessages = [...request.messages, schemaPrompt];
    let useJsonObject = false;
    let lastError: unknown = null;
    let lastFailureDetail = "";

    for (let attempt = 0; attempt <= 1; attempt += 1) {
      const isRepair = attempt > 0;
      const messages = isRepair
        ? [
            ...baseMessages,
            {
              role: "user" as const,
              content:
                "Your previous response was empty, truncated, or invalid JSON. Return the complete JSON object now. Follow the schema exactly, use no markdown, and keep the object compact enough to finish.",
            },
          ]
        : baseMessages;
      const body: Record<string, unknown> = {
        model: this.modelId,
        messages: toOpenRouterMessages(messages),
        provider: { require_parameters: true },
        temperature: isRepair ? 0 : (request.temperature ?? 0.3),
        max_tokens: isRepair
          ? Math.min(12_000, Math.max(4_000, (request.maxTokens ?? 2_500) + 2_000))
          : (request.maxTokens ?? 2_500),
        response_format: useJsonObject
          ? { type: "json_object" }
          : {
              type: "json_schema",
              json_schema: {
                name: request.schemaName,
                schema: request.schemaJson,
              },
            },
        // Structured extraction benefits more from speed and determinism than
        // from hidden reasoning tokens. The outer agent still uses the
        // configured reasoning effort for planning.
        reasoning: { effort: "none" },
      };

      let json: unknown;
      try {
        json = await this.post("/chat/completions", body, request.signal);
      } catch (error) {
        if (
          attempt === 0 &&
          !useJsonObject &&
          error instanceof SidewaysError &&
          error.code === "PROVIDER_ERROR" &&
          /response_format|json_schema/i.test(error.message)
        ) {
          this.log.warn("Model rejected json_schema response format; retrying with json_object", {
            model: this.modelId,
          });
          useJsonObject = true;
          attempt -= 1;
          continue;
        }
        throw error;
      }

      const choices = (json as Record<string, unknown>).choices;
      if (!Array.isArray(choices) || choices.length === 0) {
        lastError = new SidewaysError("PROVIDER_BAD_RESPONSE", "OpenRouter returned no choices", { status: 502 });
        lastFailureDetail = "no choices";
        continue;
      }
      const choice = choices[0] as Record<string, unknown>;
      const message = choice.message as Record<string, unknown> | undefined;
      const content = typeof message?.content === "string" ? message.content : "";
      const finishReason = typeof choice.finish_reason === "string" ? choice.finish_reason : "unknown";
      const provider = typeof (json as Record<string, unknown>).provider === "string"
        ? ((json as Record<string, unknown>).provider as string)
        : "unknown";

      if (!content.trim()) {
        lastError = new SidewaysError(
          "PROVIDER_BAD_RESPONSE",
          `Model returned an empty JSON response (finish_reason=${finishReason}, provider=${provider})`,
          { status: 502 },
        );
        lastFailureDetail = `empty content; finish_reason=${finishReason}; provider=${provider}`;
        this.log.warn("Structured response was empty", {
          schema: request.schemaName,
          provider,
          finishReason,
          attempt,
        });
        continue;
      }

      let parsedJson: unknown;
      try {
        parsedJson = parseJsonContent(content);
      } catch (error) {
        lastError = new SidewaysError("PROVIDER_BAD_RESPONSE", `Model did not return valid JSON: ${String(error)}`, {
          status: 502,
          cause: error,
        });
        lastFailureDetail = `invalid JSON; finish_reason=${finishReason}; provider=${provider}`;
        this.log.warn("Structured response was not valid JSON", {
          schema: request.schemaName,
          provider,
          finishReason,
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }

      const parsed = request.schema.safeParse(parsedJson);
      if (!parsed.success) {
        const issues = parsed.error.issues
          .slice(0, 5)
          .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
          .join("; ");
        lastError = new SidewaysError("PROVIDER_BAD_RESPONSE", `Model JSON failed validation: ${issues}`, {
          status: 502,
          details: { issues: issues.slice(0, 1_000) },
        });
        lastFailureDetail = `validation failed; finish_reason=${finishReason}; provider=${provider}`;
        this.log.warn("Structured response failed schema validation", {
          schema: request.schemaName,
          provider,
          finishReason,
          attempt,
          issues,
        });
        continue;
      }
      return parsed.data;
    }

    throw lastError instanceof SidewaysError
      ? lastError
      : new SidewaysError("PROVIDER_BAD_RESPONSE", `Structured output failed: ${lastFailureDetail || "unknown"}`, {
          status: 502,
          cause: lastError,
        });
  }

  async embed(request: EmbeddingRequest): Promise<number[][]> {
    if (request.input.length === 0) return [];
    const json = (await this.post(
      "/embeddings",
      {
        model: this.embeddingModelId,
        input: request.input,
        dimensions: this.embeddingDimensions,
      },
      request.signal,
    )) as Record<string, unknown>;
    const data = json.data;
    if (!Array.isArray(data) || data.length !== request.input.length) {
      throw new SidewaysError("PROVIDER_BAD_RESPONSE", "OpenRouter returned an unexpected embedding response", {
        status: 502,
      });
    }
    const ordered = [...data].sort((a, b) => {
      const indexA = typeof (a as Record<string, unknown>)?.index === "number" ? (a as { index: number }).index : 0;
      const indexB = typeof (b as Record<string, unknown>)?.index === "number" ? (b as { index: number }).index : 0;
      return indexA - indexB;
    });
    return ordered.map((item, index) => {
      const embedding = (item as Record<string, unknown>)?.embedding;
      if (!Array.isArray(embedding) || embedding.length !== this.embeddingDimensions) {
        throw new SidewaysError(
          "PROVIDER_BAD_RESPONSE",
          `Embedding ${index} has ${Array.isArray(embedding) ? embedding.length : "no"} dimensions; expected ${this.embeddingDimensions}. Check OPENROUTER_EMBEDDING_DIMENSIONS and the database schema.`,
          { status: 502 },
        );
      }
      if (!embedding.every((value) => typeof value === "number" && Number.isFinite(value))) {
        throw new SidewaysError("PROVIDER_BAD_RESPONSE", "Embedding contained non-numeric values", { status: 502 });
      }
      return embedding as number[];
    });
  }
}
