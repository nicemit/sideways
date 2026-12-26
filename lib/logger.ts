import { getServerConfig } from "@/lib/config";

type Level = "debug" | "info" | "warn" | "error";
type Context = Record<string, unknown>;

const LEVEL_VALUE: Record<Level | "silent", number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

function currentLevel(): Level | "silent" {
  try {
    return getServerConfig().logLevel;
  } catch {
    return (process.env.LOG_LEVEL as Level | "silent" | undefined) ?? "info";
  }
}

function write(level: Level, message: string, context: Context = {}): void {
  if (LEVEL_VALUE[level] < LEVEL_VALUE[currentLevel()]) return;
  const entry = {
    level,
    time: new Date().toISOString(),
    message,
    ...context,
  };
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export interface Logger {
  debug(message: string, context?: Context): void;
  info(message: string, context?: Context): void;
  warn(message: string, context?: Context): void;
  error(message: string, context?: Context): void;
  child(context: Context): Logger;
}

function createLogger(base: Context): Logger {
  return {
    debug: (message, context) => write("debug", message, { ...base, ...context }),
    info: (message, context) => write("info", message, { ...base, ...context }),
    warn: (message, context) => write("warn", message, { ...base, ...context }),
    error: (message, context) => write("error", message, { ...base, ...context }),
    child: (context) => createLogger({ ...base, ...context }),
  };
}

export const logger: Logger = createLogger({ service: "sideways" });

export function errorDetails(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      errorName: error.name,
      errorMessage: error.message,
      // Stack traces are useful in server logs and never sent to the browser.
      stack: process.env.NODE_ENV === "production" ? undefined : error.stack,
    };
  }
  return { error: String(error) };
}
