import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { PgExpressionRepository } from "@/lib/retrieval/pg-repository";

const testUrl = process.env.TEST_DATABASE_URL;
const model = `test/embedding-${randomUUID()}`;
const suffix = randomUUID().slice(0, 8);
const firstId = randomUUID();
const secondId = randomUUID();

function basisVector(index: number): number[] {
  const vector = new Array<number>(1536).fill(0);
  vector[index] = 1;
  return vector;
}

function vectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}

describe.skipIf(!testUrl)("PostgreSQL expression retrieval", () => {
  let pool: Pool;
  let repository: PgExpressionRepository;

  beforeAll(async () => {
    pool = new Pool({ connectionString: testUrl, max: 2 });
    const schema = await pool.query<{ table: string | null }>("SELECT to_regclass('public.expressions')::text AS table");
    if (!schema.rows[0]?.table) {
      throw new Error(
        "TEST_DATABASE_URL points at a database without the Sideways schema. Run `DATABASE_URL=$TEST_DATABASE_URL npm run db:migrate` first.",
      );
    }
    await pool.query(
      `INSERT INTO expressions
         (id, text, kind, meaning, origin, tone_tags, context_tags, themes, embedding, embedding_model, embedded_at)
       VALUES
         ($1, $2, 'metaphor', 'A test line about a lighthouse in a meeting.', 'authored', $3::text[], $4::text[], $5::text[], $6::vector, $7, now()),
         ($8, $9, 'simile', 'A test line about office equipment.', 'authored', $10::text[], $11::text[], $12::text[], $13::vector, $14, now())`,
      [
        firstId,
        `The xylotherm is a lighthouse for bored algorithms ${suffix}.`,
        ["sarcastic"],
        ["workplace"],
        ["test", "lighthouse"],
        vectorLiteral(basisVector(0)),
        model,
        secondId,
        `The xylotherm is a fax machine with tenure ${suffix}.`,
        ["funny"],
        ["workplace"],
        ["test", "equipment"],
        vectorLiteral(basisVector(1)),
        model,
      ],
    );
    repository = new PgExpressionRepository(pool);
  });

  afterAll(async () => {
    if (pool) {
      await pool.query("DELETE FROM expressions WHERE embedding_model = $1", [model]);
      await pool.end();
    }
  });

  it("retrieves with PostgreSQL full-text search", async () => {
    const hits = await repository.searchLexical(`xylotherm ${suffix}`, 5);
    expect(hits).toHaveLength(2);
    expect(hits[0]!.expression.text).toContain("xylotherm");
  });

  it("retrieves by pgvector cosine similarity for the current embedding model", async () => {
    const hits = await repository.searchSemantic(basisVector(0), 5, model);
    expect(hits).toHaveLength(2);
    expect(hits[0]!.expression.id).toBe(firstId);
    expect(hits[0]!.similarity).toBeCloseTo(1, 5);
    expect(hits[1]!.expression.id).toBe(secondId);
  });

  it("counts the library", async () => {
    expect(await repository.count()).toBeGreaterThanOrEqual(2);
  });
});
