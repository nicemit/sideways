import { getServerConfig } from "@/lib/config";
import { SidewaysError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { Pool, type PoolConfig } from "pg";

const globalPool = globalThis as unknown as { __sidewaysPool?: Pool };

export function createPoolFromUrl(url: string, ssl = false): Pool {
  const config: PoolConfig = {
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 15_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 12_000,
    statement_timeout: 10_000,
    application_name: "sideways",
    ...(ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
  const pool = new Pool(config);
  pool.on("error", (error) => {
    logger.error("Unexpected PostgreSQL pool error", { errorMessage: error.message });
  });
  return pool;
}

export function getPool(): Pool {
  if (globalPool.__sidewaysPool) return globalPool.__sidewaysPool;
  const config = getServerConfig();
  if (!config.database.url) {
    throw new SidewaysError(
      "DATABASE_UNAVAILABLE",
      "DATABASE_URL is not configured. The agent can generate comparisons, but the expression library is unavailable.",
    );
  }
  const pool = createPoolFromUrl(config.database.url, config.database.ssl);
  globalPool.__sidewaysPool = pool;
  return pool;
}

export async function checkDatabase(): Promise<{ ok: boolean; latencyMs: number | null; error?: string }> {
  const startedAt = Date.now();
  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return { ok: true, latencyMs: Date.now() - startedAt };
  } catch (error) {
    return {
      ok: false,
      latencyMs: null,
      error: error instanceof Error ? error.message.slice(0, 200) : "Unknown database error",
    };
  }
}

export async function closePool(): Promise<void> {
  if (!globalPool.__sidewaysPool) return;
  await globalPool.__sidewaysPool.end();
  globalPool.__sidewaysPool = undefined;
}
