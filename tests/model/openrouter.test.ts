import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ServerConfig } from "@/lib/config";
import { OpenRouterProvider } from "@/lib/model/openrouter";

const config: ServerConfig = {
  openrouter: {
    apiKey: "test-key",
    model: "test/model",
    baseUrl: "https://openrouter.test/api/v1",
    appName: "Sideways Test",
    reasoningEffort: "none",
    embeddingModel: "test/embedding",
    embeddingDimensions: 1536,
    requestTimeoutMs: 5_000,
  },
  database: { ssl: false },
  agent: {
    maxIterations: 8,
    maxToolCalls: 12,
    maxModelCalls: 18,
    timeoutMs: 100_000,
    toolTimeoutMs: 45_000,
    maxResults: 5,
  },
  rateLimit: { maxRequests: 5, windowMs: 60_000, dailyMax: 15 },
  logLevel: "silent",
};

const schema = z.object({ ok: z.boolean() });

function completion(content: string, finishReason = "stop", provider = "TestProvider") {
  return new Response(
    JSON.stringify({
      provider,
      choices: [{ message: { role: "assistant", content }, finish_reason: finishReason }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function jsonRequest() {
  return {
    schemaName: "test_schema",
    schema,
    schemaJson: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] },
    messages: [{ role: "user" as const, content: "Return ok true." }],
    maxTokens: 500,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("OpenRouterProvider structured output", () => {
  it("repairs an empty or invalid JSON response once with deterministic settings", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion("", "length"))
      .mockResolvedValueOnce(completion('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenRouterProvider(config, "test-key");

    const result = await provider.json(jsonRequest());

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstBody = JSON.parse(fetchMock.mock.calls[0]![1].body);
    const repairBody = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(firstBody.response_format.type).toBe("json_schema");
    expect(firstBody.reasoning.effort).toBe("none");
    expect(repairBody.temperature).toBe(0);
    expect(repairBody.reasoning.effort).toBe("none");
    expect(repairBody.messages.at(-1).content).toContain("previous response");
  });

  it("gives up after one repair attempt", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(completion('{"ok":'))
      .mockResolvedValueOnce(completion("", "length"));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenRouterProvider(config, "test-key");

    await expect(provider.json(jsonRequest())).rejects.toMatchObject({ code: "PROVIDER_BAD_RESPONSE" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("falls back to json_object when a model rejects json_schema", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "response_format json_schema is not supported" } }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(completion('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenRouterProvider(config, "test-key");

    await expect(provider.json(jsonRequest())).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body).response_format.type).toBe("json_object");
  });

  it("parses tool calls and enforces the configured model id", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: { name: "search_expressions", arguments: '{"query":"office"}' },
                  },
                ],
              },
              finish_reason: "tool_calls",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const provider = new OpenRouterProvider(config, "test-key");

    const result = await provider.chat({
      messages: [{ role: "user", content: "Find something." }],
      tools: [{ name: "search_expressions", description: "Search", parameters: { type: "object" } }],
    });

    expect(provider.modelId).toBe("test/model");
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]!.argumentsJson).toBe('{"query":"office"}');
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.parallel_tool_calls).toBe(false);
    expect(body.provider.require_parameters).toBe(true);
  });
});
