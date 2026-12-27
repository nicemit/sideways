import type { Pool } from "pg";
import { getPool } from "@/lib/db/pool";
import type { PublishInput, WallLikeResponse, WallLine, WallListResponse, WallSort } from "@/lib/wall/types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WALL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS sideways_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text text NOT NULL UNIQUE,
  thought text NOT NULL,
  kind text NOT NULL DEFAULT 'metaphor',
  source text NOT NULL DEFAULT 'generated',
  explanation text NOT NULL DEFAULT '',
  tone text NOT NULL DEFAULT 'funny',
  context text NOT NULL DEFAULT 'everyday',
  effect text NOT NULL DEFAULT 'laugh',
  length text NOT NULL DEFAULT 'balanced',
  like_count integer NOT NULL DEFAULT 0 CHECK (like_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sideways_lines ADD COLUMN IF NOT EXISTS length text NOT NULL DEFAULT 'balanced';
CREATE INDEX IF NOT EXISTS sideways_lines_likes_idx
  ON sideways_lines (like_count DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS sideways_lines_created_idx
  ON sideways_lines (created_at DESC);
CREATE INDEX IF NOT EXISTS sideways_lines_thought_idx
  ON sideways_lines (thought);
`;

const schemaState = globalThis as unknown as { __sidewaysWallSchemaReady?: boolean };

interface WallRow {
  id: string;
  text: string;
  thought: string;
  kind: string;
  source: string;
  explanation: string;
  tone: string;
  context: string;
  effect: string;
  length: string;
  like_count: number;
  created_at: Date | string;
}

function storageConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

async function wallPool(): Promise<Pool> {
  const pool = getPool();
  if (!schemaState.__sidewaysWallSchemaReady) {
    await pool.query(WALL_SCHEMA_SQL);
    schemaState.__sidewaysWallSchemaReady = true;
  }
  return pool;
}

function toWallLine(row: WallRow): WallLine {
  const createdAt = row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at);
  return {
    id: row.id,
    text: row.text,
    thought: row.thought,
    kind: row.kind,
    source: row.source,
    explanation: row.explanation,
    tone: row.tone,
    context: row.context,
    effect: row.effect,
    length: row.length || "balanced",
    likeCount: Number(row.like_count) || 0,
    createdAt,
  };
}

/**
 * Publishes successful generated comparisons to the anonymous public wall.
 * Explicitly public and anonymous: no user identifier is stored. Lines are
 * deduplicated by text; a repeated line does not overwrite the first thought.
 */
export async function publishGeneratedLines(input: PublishInput): Promise<number> {
  const comparison = input.comparisons[0];
  if (!storageConfigured() || !comparison) return 0;
  const pool = await wallPool();
  const thought = input.thought.trim().slice(0, 600);
  const text = comparison.text.trim();
  if (!thought || !text) return 0;

  const result = await pool.query(
    `INSERT INTO sideways_lines (text, thought, kind, source, explanation, tone, context, effect, length)
     SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9
     WHERE NOT EXISTS (
       SELECT 1 FROM sideways_lines WHERE thought = $2 OR text = $1
     )
     ON CONFLICT (text) DO NOTHING`,
    [
      text,
      thought,
      comparison.kind,
      comparison.source,
      comparison.explanation.trim().slice(0, 800),
      input.tone,
      input.context,
      input.effect,
      input.length,
    ],
  );
  return result.rowCount ?? 0;
}

export async function listWallLines(input: {
  sort: WallSort;
  limit: number;
  offset: number;
}): Promise<WallListResponse> {
  const limit = Math.min(Math.max(1, Math.trunc(input.limit)), 50);
  const offset = Math.min(Math.max(0, Math.trunc(input.offset)), 10_000);
  const sort: WallSort = input.sort === "new" ? "new" : "top";
  if (!storageConfigured()) {
    return { lines: [], total: 0, sort, limit, offset, available: false };
  }

  const pool = await wallPool();
  const order = sort === "new" ? "created_at DESC, id DESC" : "like_count DESC, created_at DESC, id DESC";
  const [rowsResult, countResult] = await Promise.all([
    pool.query<WallRow>(
      `SELECT id, text, thought, kind, source, explanation, tone, context, effect, length, like_count, created_at
       FROM sideways_lines
       ORDER BY ${order}
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
    pool.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM sideways_lines"),
  ]);

  return {
    lines: rowsResult.rows.map(toWallLine),
    total: Number(countResult.rows[0]?.count) || 0,
    sort,
    limit,
    offset,
    available: true,
  };
}

export async function likeWallLine(id: string): Promise<WallLikeResponse | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const pool = await wallPool();
  const result = await pool.query<{ id: string; like_count: number }>(
    `UPDATE sideways_lines
     SET like_count = like_count + 1
     WHERE id = $1
     RETURNING id, like_count`,
    [id],
  );
  const row = result.rows[0];
  if (!row) return null;
  return { id: row.id, likeCount: Number(row.like_count) || 0 };
}
