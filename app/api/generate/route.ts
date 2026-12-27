import { generateRequestSchema } from "@/lib/api/schemas";
import { runAgent } from "@/lib/agent/runtime";
import type { AgentRequest, TraceEvent } from "@/lib/agent/types";
import { getServerConfig } from "@/lib/config";
import { checkDatabase } from "@/lib/db/pool";
import { publicErrorPayload, SidewaysError, toSidewaysError } from "@/lib/errors";
import { errorDetails, logger } from "@/lib/logger";
import { OpenRouterProvider } from "@/lib/model/openrouter";
import { checkRateLimit, clientKeyFromHeaders } from "@/lib/rate-limit";
import { PgExpressionRepository } from "@/lib/retrieval/pg-repository";
import { RetrievalService } from "@/lib/retrieval/service";
import { publishGeneratedLines } from "@/lib/wall/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 150;

const MAX_BODY_BYTES = 24_000;

function jsonError(error: unknown, extraHeaders?: Record<string, string>): Response {
  const sidewaysError = toSidewaysError(error);
  return Response.json(publicErrorPayload(sidewaysError), {
    status: sidewaysError.status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function sse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const log = logger.child({ component: "api.generate", requestId });
  const startedAt = Date.now();

  let config;
  try {
    config = getServerConfig();
  } catch (error) {
    log.error("Invalid server configuration", errorDetails(error));
    return jsonError(new SidewaysError("CONFIGURATION", "Invalid server configuration", { cause: error }));
  }

  const clientKey = clientKeyFromHeaders(request.headers);
  const limit = checkRateLimit(clientKey, {
    maxRequests: config.rateLimit.maxRequests,
    windowMs: config.rateLimit.windowMs,
    dailyMax: config.rateLimit.dailyMax,
  });
  if (!limit.allowed) {
    const rateLimitError =
      limit.blockedBy === "day"
        ? new SidewaysError("DAILY_LIMIT_REACHED", "Daily generation limit reached")
        : new SidewaysError("RATE_LIMITED", "Rate limit exceeded");
    log.warn("Generation rate limited", { scope: limit.blockedBy, retryAfterMs: limit.resetInMs });
    return jsonError(rateLimitError, {
      "Retry-After": String(Math.max(1, Math.ceil(limit.resetInMs / 1_000))),
      "X-RateLimit-Limit": String(config.rateLimit.maxRequests),
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Daily-Limit": String(config.rateLimit.dailyMax),
      "X-RateLimit-Daily-Remaining": String(limit.dailyRemaining ?? 0),
    });
  }
  const rateLimitHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(config.rateLimit.maxRequests),
    "X-RateLimit-Remaining": String(limit.remaining),
    "X-RateLimit-Daily-Limit": String(config.rateLimit.dailyMax),
    "X-RateLimit-Daily-Remaining": String(limit.dailyRemaining ?? 0),
  };

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonError(new SidewaysError("INVALID_INPUT", "Request body is too large."));
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(new SidewaysError("INVALID_INPUT", "Request body must be valid JSON."));
  }
  const parsed = generateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "request"}: ${issue.message}`)
      .join("; ");
    return jsonError(new SidewaysError("INVALID_INPUT", message));
  }

  if (!config.openrouter.apiKey) {
    return jsonError(
      new SidewaysError(
        "CONFIGURATION",
        "OPENROUTER_API_KEY is not configured. Add it to .env.local and restart the server.",
      ),
    );
  }

  const agentRequest: AgentRequest = {
    ...parsed.data,
    avoid: parsed.data.avoid ?? [],
    variation: parsed.data.variation ?? crypto.randomUUID(),
  };

  let provider: OpenRouterProvider;
  let retrieval: RetrievalService | null = null;
  try {
    provider = new OpenRouterProvider(config, config.openrouter.apiKey);
    if (config.database.url) {
      const repository = new PgExpressionRepository();
      retrieval = new RetrievalService({
        repository,
        embeddingModel: config.openrouter.embeddingModel,
        embedQuery: async (query, signal) => {
          const vectors = await provider.embed({ input: [query], signal });
          const vector = vectors[0];
          if (!vector) throw new Error("Embedding provider returned no vector");
          return vector;
        },
      });
    }
  } catch (error) {
    log.error("Failed to initialize agent dependencies", errorDetails(error));
    return jsonError(new SidewaysError("CONFIGURATION", "Could not initialize the agent.", { cause: error }));
  }

  const runController = new AbortController();
  const onRequestAbort = () => runController.abort(request.signal.reason);
  if (request.signal.aborted) onRequestAbort();
  else request.signal.addEventListener("abort", onRequestAbort, { once: true });

  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(sse(event, data));
        } catch {
          closed = true;
        }
      };
      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 15_000);

      try {
        const result = await runAgent({
          request: agentRequest,
          model: provider,
          retrieval,
          limits: config.agent,
          signal: runController.signal,
          onEvent: (event: TraceEvent) => send("trace", event),
          log,
        });
        if (result.comparisons.length > 0) {
          try {
            const published = await publishGeneratedLines({
              thought: agentRequest.idea,
              tone: agentRequest.tone,
              context: agentRequest.context,
              effect: agentRequest.effect,
              length: agentRequest.length,
              comparisons: result.comparisons,
            });
            if (published > 0) {
              log.debug("Published lines to the wall", { count: published });
            }
          } catch (error) {
            if (!(error instanceof SidewaysError && error.code === "DATABASE_UNAVAILABLE")) {
              log.warn("Could not publish lines to the wall", errorDetails(error));
            }
          }
        }
        send("result", result);
        log.info("Generation completed", {
          status: result.status,
          durationMs: Date.now() - startedAt,
          iterations: result.meta.iterations,
          toolCalls: result.meta.toolCalls,
          modelCalls: result.meta.modelCalls,
          candidates: result.meta.candidateCount,
          evaluated: result.meta.evaluatedCount,
          tools: result.meta.toolsUsed.join(","),
          warnings: result.meta.warnings.length,
          stopReason: result.meta.stopReason,
          finalization: result.meta.finalization,
          recoveryAttempts: result.ledger.recoveryAttempts,
          tone: agentRequest.tone,
          context: agentRequest.context,
          effect: agentRequest.effect,
        });
      } catch (error) {
        const sidewaysError = toSidewaysError(error);
        if (runController.signal.aborted && request.signal.aborted) {
          log.info("Client disconnected", { durationMs: Date.now() - startedAt });
        } else {
          log.error("Generation failed", {
            code: sidewaysError.code,
            durationMs: Date.now() - startedAt,
            ...errorDetails(error),
          });
          send("error", publicErrorPayload(sidewaysError));
        }
      } finally {
        clearInterval(heartbeat);
        request.signal.removeEventListener("abort", onRequestAbort);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // The client may already have closed the stream.
          }
        }
      }
    },
    cancel() {
      closed = true;
      runController.abort(new DOMException("Client cancelled the response", "AbortError"));
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Request-Id": requestId,
      ...rateLimitHeaders,
    },
  });
}

export async function GET(): Promise<Response> {
  // A small readiness check for clients that probe the endpoint.
  try {
    const database = await checkDatabase();
    return Response.json(
      { ok: database.ok, endpoint: "/api/generate", method: "POST" },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { ok: false, endpoint: "/api/generate", method: "POST" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
