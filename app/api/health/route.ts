import { getServerConfig } from "@/lib/config";
import { checkDatabase } from "@/lib/db/pool";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  let configured = false;
  let model = "unknown";
  try {
    const config = getServerConfig();
    configured = Boolean(config.openrouter.apiKey);
    model = config.openrouter.model;
  } catch {
    return Response.json(
      {
        status: "degraded",
        checks: {
          database: { ok: false, latencyMs: null, error: "configuration_invalid" },
          openrouter: { configured: false, model: "unknown" },
        },
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const database = await checkDatabase();
  const status = configured && database.ok ? "ok" : "degraded";
  if (!database.ok) {
    logger.warn("Health check: database unavailable", { error: database.error });
  }
  if (!configured) {
    logger.warn("Health check: OpenRouter is not configured");
  }

  return Response.json(
    {
      status,
      checks: {
        database: {
          ok: database.ok,
          latencyMs: database.latencyMs,
          ...(database.ok ? {} : { error: "database_unavailable" }),
        },
        openrouter: { configured, model },
      },
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
