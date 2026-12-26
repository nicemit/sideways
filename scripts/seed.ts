import { config as loadEnv } from "dotenv";
import path from "node:path";
import { Client } from "pg";
import { SEED_EXPRESSIONS } from "@/db/seed/expressions";
import { getServerConfig } from "@/lib/config";
import { OpenRouterProvider } from "@/lib/model/openrouter";

for (const file of [".env.local", ".env"]) {
  loadEnv({ path: path.resolve(process.cwd(), file), quiet: true, override: false });
}

const args = new Set(process.argv.slice(2));
const withEmbeddings = !args.has("--no-embeddings");
const reembed = args.has("--reembed");
const BATCH_SIZE = 24;

function vectorLiteral(values: number[]): string {
  return `[${values.join(",")}]`;
}

function embeddingInput(expression: (typeof SEED_EXPRESSIONS)[number]): string {
  return [
    expression.text,
    `Meaning: ${expression.meaning}`,
    `Tones: ${expression.toneTags.join(", ")}`,
    `Themes: ${expression.themes.join(", ")}`,
  ].join("\n");
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is required. Copy .env.example to .env.local and start the database.");
  }
  const seedStartedAt = Date.now();
  const config = getServerConfig();
  let provider: OpenRouterProvider | null = null;
  if (withEmbeddings) {
    if (!config.openrouter.apiKey) {
      throw new Error(
        "OPENROUTER_API_KEY is required to create semantic embeddings. Set it, or run `npm run db:seed -- --no-embeddings` to seed lexical search only.",
      );
    }
    provider = new OpenRouterProvider(config, config.openrouter.apiKey);
  }

  const client = new Client({
    connectionString: url,
    ssl: config.database.ssl ? { rejectUnauthorized: false } : undefined,
    application_name: "sideways-seed",
  });
  await client.connect();

  try {
    const existingResult = await client.query<{
      text: string;
      embedding_model: string | null;
      has_embedding: boolean;
    }>("SELECT text, embedding_model, embedding IS NOT NULL AS has_embedding FROM expressions");
    const existing = new Map(
      existingResult.rows.map((row) => [
        row.text,
        { embeddingModel: row.embedding_model, hasEmbedding: row.has_embedding },
      ]),
    );

    const needsEmbedding = withEmbeddings
      ? SEED_EXPRESSIONS.filter((expression) => {
          const row = existing.get(expression.text);
          if (!row) return true;
          if (reembed) return true;
          return !row.hasEmbedding || row.embeddingModel !== config.openrouter.embeddingModel;
        })
      : [];

    const embeddings = new Map<string, number[]>();
    if (provider && needsEmbedding.length > 0) {
      console.log(
        `Embedding ${needsEmbedding.length} expressions with ${config.openrouter.embeddingModel} (${config.openrouter.embeddingDimensions}d) in batches of ${BATCH_SIZE}...`,
      );
      for (let offset = 0; offset < needsEmbedding.length; offset += BATCH_SIZE) {
        const batch = needsEmbedding.slice(offset, offset + BATCH_SIZE);
        const batchStartedAt = Date.now();
        const vectors = await provider.embed({ input: batch.map(embeddingInput) });
        batch.forEach((expression, index) => {
          const vector = vectors[index];
          if (!vector) throw new Error(`Missing embedding for "${expression.text.slice(0, 60)}..."`);
          embeddings.set(expression.text, vector);
        });
        console.log(
          `  embedded ${Math.min(offset + batch.length, needsEmbedding.length)}/${needsEmbedding.length} (${Date.now() - batchStartedAt}ms)`,
        );
      }
    } else if (withEmbeddings) {
      console.log("All embeddings are current for this model; skipped embedding calls.");
    }

    let inserted = 0;
    let updated = 0;
    await client.query("BEGIN");
    try {
      for (const expression of SEED_EXPRESSIONS) {
        const vector = embeddings.get(expression.text);
        const hadRow = existing.has(expression.text);
        const embeddingClause = vector
          ? ", embedding = $10::vector, embedding_model = $11, embedded_at = now()"
          : "";
        const sql = `
          INSERT INTO expressions (
            text, kind, meaning, origin, attribution, tone_tags, context_tags,
            themes, usage_note, embedding, embedding_model, embedded_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6::text[], $7::text[], $8::text[], $9,
            ${vector ? "$10::vector, $11, now()" : "NULL, NULL, NULL"}
          )
          ON CONFLICT (text) DO UPDATE SET
            kind = EXCLUDED.kind,
            meaning = EXCLUDED.meaning,
            origin = EXCLUDED.origin,
            attribution = EXCLUDED.attribution,
            tone_tags = EXCLUDED.tone_tags,
            context_tags = EXCLUDED.context_tags,
            themes = EXCLUDED.themes,
            usage_note = EXCLUDED.usage_note,
            updated_at = now()
            ${embeddingClause}
        `;
        const values = [
          expression.text,
          expression.kind,
          expression.meaning,
          expression.origin,
          expression.attribution ?? null,
          expression.toneTags,
          expression.contextTags,
          expression.themes,
          expression.usageNote ?? null,
          ...(vector ? [vectorLiteral(vector), config.openrouter.embeddingModel] : []),
        ];
        await client.query(sql, values);
        if (hadRow) updated += 1;
        else inserted += 1;
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }

    const stats = await client.query<{ total: string; embedded: string }>(
      "SELECT count(*)::text AS total, count(embedding)::text AS embedded FROM expressions",
    );
    console.log(
      `Seed complete in ${((Date.now() - seedStartedAt) / 1000).toFixed(2)}s: ${inserted} inserted, ${updated} updated. Library now has ${stats.rows[0]?.total} expressions (${stats.rows[0]?.embedded} with embeddings).`,
    );
    if (!withEmbeddings) {
      console.log("Lexical search is ready. Semantic search will be empty until you run the seed with embeddings.");
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seed failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
