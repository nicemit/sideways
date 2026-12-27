import { errorDetails, logger } from "@/lib/logger";
import { checkRateLimit, clientKeyFromHeaders } from "@/lib/rate-limit";
import { likeWallLine, wallBackend } from "@/lib/wall/store";
import type { WallLikeResponse } from "@/lib/wall/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const limit = checkRateLimit(`wall-like:${clientKeyFromHeaders(request.headers)}`, {
    maxRequests: 120,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return json(
      { error: { code: "RATE_LIMITED", message: "Too many likes. Try again in a moment." } },
      429,
      { "Retry-After": String(Math.ceil(limit.resetInMs / 1_000)), "X-RateLimit-Remaining": "0" },
    );
  }

  if (wallBackend() === "none") {
    return json(
      { error: { code: "WALL_UNAVAILABLE", message: "The wall is unavailable right now." } },
      503,
    );
  }

  try {
    const liked = await likeWallLine(id);
    if (!liked) {
      return json({ error: { code: "NOT_FOUND", message: "That line is not on the wall." } }, 404);
    }
    const payload: WallLikeResponse = liked;
    return json(payload);
  } catch (error) {
    logger.warn("Wall like failed", errorDetails(error));
    return json(
      { error: { code: "WALL_UNAVAILABLE", message: "The wall is unavailable right now." } },
      503,
    );
  }
}
