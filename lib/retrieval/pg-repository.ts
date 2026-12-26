import { getPool } from "@/lib/db/pool";
import type {
  ExpressionRecord,
  ExpressionRepository,
  LexicalHit,
  SemanticHit,
} from "@/lib/retrieval/types";
import type { ComparisonKind } from "@/lib/domain/options";
import type { Pool } from "pg";

interface ExpressionRow {
  id: string;
  text: string;
  kind: string;
  meaning: string;
  origin: string;
  attribution: string | null;
  tone_tags: string[];
  context_tags: string[];
  themes: string[];
  usage_note: string | null;
  usage_count: number;
  rank?: number | string;
  similarity?: number | string;
}

function toRecord(row: ExpressionRow): ExpressionRecord {
  const kinds = new Set<ComparisonKind>(["simile", "metaphor", "analogy", "one-liner"]);
  return {
    id: row.id,
    text: row.text,
    kind: kinds.has(row.kind as ComparisonKind) ? (row.kind as ComparisonKind) : "simile",
    meaning: row.meaning,
    origin: row.origin,
    attribution: row.attribution,
    toneTags: row.tone_tags ?? [],
    contextTags: row.context_tags ?? [],
    themes: row.themes ?? [],
    usageNote: row.usage_note,
    usageCount: Number(row.usage_count ?? 0),
  };
}

function vectorLiteral(values: number[]): string {
  if (!values.every((value) => Number.isFinite(value))) {
    throw new Error("Cannot query with a non-finite embedding");
  }
  return `[${values.join(",")}]`;
}

const COLUMNS = `
  id, text, kind, meaning, origin, attribution, tone_tags, context_tags,
  themes, usage_note, usage_count
`;

export class PgExpressionRepository implements ExpressionRepository {
  constructor(private readonly pool: Pool = getPool()) {}

  async count(): Promise<number> {
    const result = await this.pool.query<{ count: string }>("SELECT count(*)::text AS count FROM expressions");
    return Number(result.rows[0]?.count ?? 0);
  }

  async searchLexical(query: string, limit: number): Promise<LexicalHit[]> {
    const result = await this.pool.query<ExpressionRow>(
      `
        WITH q AS (SELECT websearch_to_tsquery('english', $1) AS query)
        SELECT ${COLUMNS},
               ts_rank_cd(search_vector, q.query) AS rank
        FROM expressions, q
        WHERE q.query IS NOT NULL
          AND search_vector @@ q.query
        ORDER BY rank DESC, usage_count DESC, random()
        LIMIT $2
      `,
      [query, limit],
    );
    return result.rows.map((row) => ({
      expression: toRecord(row),
      rank: Number(row.rank ?? 0),
    }));
  }

  async searchSemantic(embedding: number[], limit: number, embeddingModel: string): Promise<SemanticHit[]> {
    const result = await this.pool.query<ExpressionRow>(
      `
        SELECT ${COLUMNS},
               1 - (embedding <=> $1::vector) AS similarity
        FROM expressions
        WHERE embedding IS NOT NULL
          AND embedding_model = $3
        ORDER BY embedding <=> $1::vector
        LIMIT $2
      `,
      [vectorLiteral(embedding), limit, embeddingModel],
    );
    return result.rows.map((row) => ({
      expression: toRecord(row),
      similarity: Number(row.similarity ?? 0),
    }));
  }

  async incrementUsage(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.pool.query("UPDATE expressions SET usage_count = usage_count + 1, updated_at = now() WHERE id = ANY($1::uuid[])", [
      ids,
    ]);
  }
}
