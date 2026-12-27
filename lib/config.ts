import { z } from "zod";

const positiveInt = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const optionalNonEmpty = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

const envSchema = z.object({
  OPENROUTER_API_KEY: optionalNonEmpty,
  OPENROUTER_MODEL: z.string().trim().min(1),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  OPENROUTER_APP_NAME: z.string().trim().default("Sideways"),
  OPENROUTER_APP_URL: z.string().url().optional(),
  OPENROUTER_REASONING_EFFORT: z.enum(["low", "medium", "high", "none"]).default("none"),
  OPENROUTER_EMBEDDING_MODEL: z.string().trim().min(1).default("openai/text-embedding-3-small"),
  OPENROUTER_EMBEDDING_DIMENSIONS: positiveInt(1536, 64, 4096),
  OPENROUTER_REQUEST_TIMEOUT_MS: positiveInt(60_000, 5_000, 300_000),
  DATABASE_URL: optionalNonEmpty,
  DATABASE_SSL: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  AGENT_MAX_ITERATIONS: positiveInt(8, 1, 20),
  AGENT_MAX_TOOL_CALLS: positiveInt(12, 1, 30),
  AGENT_MAX_MODEL_CALLS: positiveInt(18, 2, 50),
  AGENT_TIMEOUT_MS: positiveInt(120_000, 5_000, 300_000),
  AGENT_TOOL_TIMEOUT_MS: positiveInt(45_000, 1_000, 120_000),
  AGENT_MAX_RESULTS: positiveInt(5, 1, 8),
  RATE_LIMIT_MAX_REQUESTS: positiveInt(5, 1, 10_000),
  RATE_LIMIT_WINDOW_MS: positiveInt(60_000, 1_000, 3_600_000),
  RATE_LIMIT_DAILY_MAX: positiveInt(15, 1, 1_000_000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error", "silent"]).default("info"),
});

export type AgentLimits = {
  maxIterations: number;
  maxToolCalls: number;
  maxModelCalls: number;
  timeoutMs: number;
  toolTimeoutMs: number;
  maxResults: number;
};

export type ServerConfig = {
  openrouter: {
    apiKey?: string;
    model: string;
    baseUrl: string;
    appName: string;
    appUrl?: string;
    reasoningEffort?: "low" | "medium" | "high" | "none";
    embeddingModel: string;
    embeddingDimensions: number;
    requestTimeoutMs: number;
  };
  database: {
    url?: string;
    ssl: boolean;
  };
  agent: AgentLimits;
  rateLimit: {
    maxRequests: number;
    windowMs: number;
    dailyMax: number;
  };
  logLevel: "debug" | "info" | "warn" | "error" | "silent";
};

let cached: ServerConfig | null = null;
let cachedSignature = "";

export function getServerConfig(): ServerConfig {
  // Re-read if the relevant environment changed (useful in tests).
  const signature = [
    process.env.OPENROUTER_API_KEY,
    process.env.OPENROUTER_MODEL,
    process.env.OPENROUTER_EMBEDDING_MODEL,
    process.env.OPENROUTER_EMBEDDING_DIMENSIONS,
    process.env.DATABASE_URL,
    process.env.AGENT_MAX_ITERATIONS,
    process.env.AGENT_TIMEOUT_MS,
  ].join("\u0000");
  if (cached && signature === cachedSignature) return cached;

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const env = parsed.data;
  cached = {
    openrouter: {
      apiKey: env.OPENROUTER_API_KEY,
      model: env.OPENROUTER_MODEL,
      baseUrl: env.OPENROUTER_BASE_URL.replace(/\/+$/, ""),
      appName: env.OPENROUTER_APP_NAME,
      appUrl: env.OPENROUTER_APP_URL,
      reasoningEffort: env.OPENROUTER_REASONING_EFFORT,
      embeddingModel: env.OPENROUTER_EMBEDDING_MODEL,
      embeddingDimensions: env.OPENROUTER_EMBEDDING_DIMENSIONS,
      requestTimeoutMs: env.OPENROUTER_REQUEST_TIMEOUT_MS,
    },
    database: {
      url: env.DATABASE_URL,
      ssl: env.DATABASE_SSL,
    },
    agent: {
      maxIterations: env.AGENT_MAX_ITERATIONS,
      maxToolCalls: env.AGENT_MAX_TOOL_CALLS,
      maxModelCalls: env.AGENT_MAX_MODEL_CALLS,
      timeoutMs: env.AGENT_TIMEOUT_MS,
      toolTimeoutMs: env.AGENT_TOOL_TIMEOUT_MS,
      maxResults: env.AGENT_MAX_RESULTS,
    },
    rateLimit: {
      maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      dailyMax: env.RATE_LIMIT_DAILY_MAX,
    },
    logLevel: env.LOG_LEVEL,
  };
  cachedSignature = signature;
  return cached;
}

export function resetServerConfigCache(): void {
  cached = null;
  cachedSignature = "";
}

export function requireOpenRouterKey(config = getServerConfig()): string {
  if (!config.openrouter.apiKey) {
    throw new Error("OPENROUTER_API_KEY is not set.");
  }
  return config.openrouter.apiKey;
}
