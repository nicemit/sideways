# Database

Sideways uses PostgreSQL 16 + pgvector with explicit SQL and a small migration runner. No ORM.

```text
db/migrations/001_init.sql            expressions schema, FTS generated column, GIN + HNSW indexes
db/migrations/002_generated_lines.sql anonymous wall table sideways_lines
db/seed/expressions.ts                95 authored starter expressions across tones/contexts
scripts/migrate.ts                    checksum-aware migration runner with advisory lock
scripts/seed.ts                       idempotent upsert + OpenRouter embedding batches
```

## Commands

```bash
npm run db:migrate      # apply pending migrations
npm run db:seed         # upsert expressions and generate missing embeddings
npm run db:seed:lexical # upsert expressions without embeddings (lexical search only)
npm run db:setup        # db:migrate + db:seed
```

The local database comes from `docker-compose.yml` (PostgreSQL 16 + pgvector on port 5433, database `sideways`, matching `DATABASE_URL` in `.env.example`). The migration runner creates the expression library and the wall table. The wall repository also ensures `sideways_lines` on first use.

## Seeding without embeddings

If you do not want to spend embedding calls yet, run `npm run db:seed:lexical`. Semantic search stays empty until you run `npm run db:seed` with `OPENROUTER_API_KEY` set. The agent still works with an empty or partially embedded library.

## Seeding and startup notes

Seeding is an explicit setup command, never part of `next dev`, `next build`, or `next start`.

- The 95 seed expressions are **static, authored TypeScript** in `db/seed/expressions.ts`. They are not generated through repeated LLM calls.
- Embeddings are generated in **batches of 24** (four OpenRouter requests for the current library), not one request per expression.
- Re-running the seed is idempotent. Fresh embeddings are reused; `--reembed` forces a full re-embed (`npm run db:seed -- --reembed`).
- `npm run db:seed` is only required for initial setup or when you intentionally change the library or embedding model.

## Does retrieval earn its complexity?

Keep the current scope, but do not expand it for show. In observed runs, search adds roughly **1.1–1.4s**, returns six references, and registers at most two library candidates per search. Generated lines usually dominate the final shortlist, but an adapted library line occasionally makes it through (for example, a supply-officer comparison built from the group-project seed line). The library is inspiration and provenance, not the main event.

The smallest sensible improvements, which are implemented here, are: reuse fresh embeddings, batch embedding calls, log timings, cap registered library candidates, and degrade to lexical/generated-only when the database or embeddings are unavailable. If retrieval is ever shown not to improve blind evaluations, the next step should be to measure and prune, not to add a larger dataset.
