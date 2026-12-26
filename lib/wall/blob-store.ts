import { get, put } from "@vercel/blob";
import type { PublishInput, WallLikeResponse, WallLine, WallListResponse, WallSort } from "@/lib/wall/types";

const STORE_PATH = "sideways-wall/lines.json";
const MAX_WRITE_ATTEMPTS = 4;

export function blobWallConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

interface Snapshot {
  etag: string | null;
  lines: WallLine[];
}

function isWallLine(value: unknown): value is WallLine {
  if (!value || typeof value !== "object") return false;
  const line = value as Partial<WallLine>;
  return (
    typeof line.id === "string" &&
    typeof line.text === "string" &&
    typeof line.thought === "string" &&
    typeof line.likeCount === "number" &&
    typeof line.createdAt === "string"
  );
}

async function readSnapshot(): Promise<Snapshot> {
  const result = await get(STORE_PATH, { access: "private", useCache: false });
  if (!result) return { etag: null, lines: [] };
  if (result.statusCode !== 200 || !result.stream) {
    return { etag: result.blob.etag ?? null, lines: [] };
  }
  const text = await new Response(result.stream).text();
  try {
    const parsed: unknown = JSON.parse(text);
    const lines = Array.isArray(parsed) ? parsed.filter(isWallLine) : [];
    return { etag: result.blob.etag ?? null, lines: lines.map((line) => ({ ...line })) };
  } catch {
    return { etag: result.blob.etag ?? null, lines: [] };
  }
}

async function writeSnapshot(lines: WallLine[], etag: string | null): Promise<void> {
  await put(STORE_PATH, JSON.stringify(lines), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
    ...(etag ? { ifMatch: etag } : {}),
  });
}

async function mutateLines<T>(
  mutate: (lines: WallLine[]) => { changed: boolean; lines: WallLine[]; result: T },
): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt += 1) {
    const snapshot = await readSnapshot();
    const outcome = mutate(snapshot.lines.map((line) => ({ ...line })));
    if (!outcome.changed) return outcome.result;
    try {
      await writeSnapshot(outcome.lines, snapshot.etag);
      return outcome.result;
    } catch (error) {
      lastError = error;
      // Another request may have changed the JSON blob; retry with the fresh ETag.
      await new Promise((resolve) => setTimeout(resolve, 30 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Could not update the wall store.");
}

export async function publishGeneratedLinesBlob(input: PublishInput): Promise<number> {
  if (input.comparisons.length === 0) return 0;
  const thought = input.thought.trim().slice(0, 600);
  if (!thought) return 0;
  return mutateLines((lines) => {
    const existing = new Set(lines.map((line) => line.text));
    let inserted = 0;
    for (const comparison of input.comparisons) {
      const text = comparison.text.trim();
      if (!text || existing.has(text)) continue;
      existing.add(text);
      lines.push({
        id: crypto.randomUUID(),
        text,
        thought,
        kind: comparison.kind,
        source: comparison.source,
        explanation: comparison.explanation.trim().slice(0, 800),
        tone: input.tone,
        context: input.context,
        effect: input.effect,
        likeCount: 0,
        createdAt: new Date().toISOString(),
      });
      inserted += 1;
    }
    return { changed: inserted > 0, lines, result: inserted };
  });
}

export async function listWallLinesBlob(input: {
  sort: WallSort;
  limit: number;
  offset: number;
}): Promise<WallListResponse> {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit)), 50);
  const offset = Math.min(Math.max(0, Math.trunc(input.offset)), 10_000);
  const sort: WallSort = input.sort === "new" ? "new" : "top";
  const snapshot = await readSnapshot();
  const sorted = [...snapshot.lines].sort((a, b) => {
    if (sort === "top") {
      const likes = b.likeCount - a.likeCount;
      if (likes !== 0) return likes;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  return {
    lines: sorted.slice(offset, offset + limit),
    total: sorted.length,
    sort,
    limit,
    offset,
    available: true,
  };
}

export async function likeWallLineBlob(id: string): Promise<WallLikeResponse | null> {
  return mutateLines((lines) => {
    const line = lines.find((item) => item.id === id);
    if (!line) return { changed: false, lines, result: null };
    line.likeCount += 1;
    return { changed: true, lines, result: { id: line.id, likeCount: line.likeCount } };
  });
}
