import {
  blobWallConfigured,
  likeWallLineBlob,
  listWallLinesBlob,
  publishGeneratedLinesBlob,
} from "@/lib/wall/blob-store";
import {
  likeWallLine as likeWallLinePostgres,
  listWallLines as listWallLinesPostgres,
  publishGeneratedLines as publishGeneratedLinesPostgres,
} from "@/lib/wall/repository";
import type { PublishInput, WallLikeResponse, WallListResponse, WallSort } from "@/lib/wall/types";

export type WallBackend = "postgres" | "blob" | "none";

export function wallBackend(): WallBackend {
  if (process.env.DATABASE_URL) return "postgres";
  if (blobWallConfigured()) return "blob";
  return "none";
}

export async function publishGeneratedLines(input: PublishInput): Promise<number> {
  const backend = wallBackend();
  if (backend === "postgres") return publishGeneratedLinesPostgres(input);
  if (backend === "blob") return publishGeneratedLinesBlob(input);
  return 0;
}

export async function listWallLines(input: {
  sort: WallSort;
  limit: number;
  offset: number;
}): Promise<WallListResponse> {
  const backend = wallBackend();
  if (backend === "postgres") return listWallLinesPostgres(input);
  if (backend === "blob") return listWallLinesBlob(input);
  return {
    lines: [],
    total: 0,
    sort: input.sort === "new" ? "new" : "top",
    limit: Math.min(Math.max(1, Math.trunc(input.limit)), 50),
    offset: Math.min(Math.max(0, Math.trunc(input.offset)), 10_000),
    available: false,
  };
}

export async function likeWallLine(id: string): Promise<WallLikeResponse | null> {
  const backend = wallBackend();
  if (backend === "postgres") return likeWallLinePostgres(id);
  if (backend === "blob") return likeWallLineBlob(id);
  return null;
}
