import { errorDetails, logger } from "@/lib/logger";
import { listWallLines } from "@/lib/wall/store";
import type { WallListResponse, WallSort } from "@/lib/wall/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseBoundedInt(value: string | null, fallback: number, min: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function json(payload: WallListResponse, status = 200): Response {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const sort: WallSort = url.searchParams.get("sort") === "new" ? "new" : "top";
  const limit = parseBoundedInt(url.searchParams.get("limit"), 24, 1, 50);
  const offset = parseBoundedInt(url.searchParams.get("offset"), 0, 0, 10_000);

  try {
    const result = await listWallLines({ sort, limit, offset });
    return json(result);
  } catch (error) {
    logger.warn("Wall list failed", errorDetails(error));
    return json({ lines: [], total: 0, sort, limit, offset, available: false });
  }
}
