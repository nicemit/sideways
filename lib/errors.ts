export type ErrorCode =
  | "INVALID_INPUT"
  | "CONFIGURATION"
  | "PROVIDER_AUTH"
  | "PROVIDER_RATE_LIMIT"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_ERROR"
  | "PROVIDER_BAD_RESPONSE"
  | "DATABASE_UNAVAILABLE"
  | "TOOL_INVALID_ARGUMENTS"
  | "TOOL_TIMEOUT"
  | "TOOL_FAILED"
  | "AGENT_TIMEOUT"
  | "AGENT_BUDGET_EXCEEDED"
  | "NO_RESULTS"
  | "RATE_LIMITED"
  | "DAILY_LIMIT_REACHED"
  | "INTERNAL";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  CONFIGURATION: 503,
  PROVIDER_AUTH: 502,
  PROVIDER_RATE_LIMIT: 503,
  PROVIDER_TIMEOUT: 504,
  PROVIDER_ERROR: 502,
  PROVIDER_BAD_RESPONSE: 502,
  DATABASE_UNAVAILABLE: 503,
  TOOL_INVALID_ARGUMENTS: 400,
  TOOL_TIMEOUT: 504,
  TOOL_FAILED: 500,
  AGENT_TIMEOUT: 504,
  AGENT_BUDGET_EXCEEDED: 429,
  NO_RESULTS: 422,
  RATE_LIMITED: 429,
  DAILY_LIMIT_REACHED: 429,
  INTERNAL: 500,
};

const PUBLIC_MESSAGE: Partial<Record<ErrorCode, string>> = {
  CONFIGURATION: "The server is not configured yet. Add the required environment variables and restart.",
  PROVIDER_AUTH: "The model provider rejected the server's credentials.",
  PROVIDER_RATE_LIMIT: "The model provider is busy. Try again in a moment.",
  PROVIDER_TIMEOUT: "The model took too long to respond. Try again.",
  PROVIDER_ERROR: "The model provider could not complete the request. Try again.",
  PROVIDER_BAD_RESPONSE: "The model returned something Sideways could not read. Try again.",
  DATABASE_UNAVAILABLE: "The expression library is unavailable right now.",
  TOOL_TIMEOUT: "A research step took too long.",
  AGENT_TIMEOUT: "The agent ran out of time. Try again with a shorter brief.",
  AGENT_BUDGET_EXCEEDED: "The agent reached its work limit. Try again.",
  NO_RESULTS: "The agent could not produce a strong enough comparison. Try rephrasing the brief.",
  RATE_LIMITED: "Too many requests. Wait a minute and try again.",
  DAILY_LIMIT_REACHED: "You've reached the daily limit. Try again later.",
  INTERNAL: "Something went wrong on our side. Try again.",
};

export class SidewaysError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly expose: boolean;
  readonly details?: Record<string, unknown>;
  override readonly cause?: unknown;

  constructor(
    code: ErrorCode,
    message: string,
    options: { status?: number; expose?: boolean; cause?: unknown; details?: Record<string, unknown> } = {},
  ) {
    super(message);
    this.name = "SidewaysError";
    this.code = code;
    this.status = options.status ?? STATUS_BY_CODE[code];
    this.expose = options.expose ?? true;
    this.cause = options.cause;
    this.details = options.details;
  }

  publicMessage(): string {
    return PUBLIC_MESSAGE[this.code] ?? this.message;
  }
}

export function isSidewaysError(error: unknown): error is SidewaysError {
  return error instanceof SidewaysError;
}

export function toSidewaysError(error: unknown, fallbackCode: ErrorCode = "INTERNAL"): SidewaysError {
  if (isSidewaysError(error)) return error;
  return new SidewaysError(fallbackCode, error instanceof Error ? error.message : "Unknown error", {
    cause: error,
    expose: false,
  });
}

export function publicErrorPayload(error: unknown): {
  error: { code: ErrorCode; message: string };
} {
  const sidewaysError = toSidewaysError(error);
  return {
    error: {
      code: sidewaysError.code,
      message: sidewaysError.expose ? sidewaysError.publicMessage() : PUBLIC_MESSAGE[sidewaysError.code] ?? "Something went wrong.",
    },
  };
}
