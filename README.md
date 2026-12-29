# Sideways

**Say it sideways.** Sideways is an agentic comparison generator for lines that make a point: similes, metaphors, analogies, and one-liners that are funny, dark, clever, poetic, sarcastic, savage, absurd, warm, or smart.

Throw in a person, object, feeling, opinion, or very specific situation. Pick a vibe and a setting. A small tool-using agent reads the subtext, searches an expression library, explores unusual angles, writes candidates, scores them, and returns the strongest lines.

The creative target is the pleasure of a great TV presenter's aside: an ordinary subject connected to something it has no business being next to, delivered with a straight face. The app does not imitate any presenter or show.

- Live site: <https://sideways.carboralabs.com>
- Source code: <https://github.com/nicemit/sideways> (public)

## Quick start

Prerequisites: Node.js 20.9+ (24 recommended), npm, and Docker for the local PostgreSQL + pgvector database.

```bash
npm install
docker compose up -d db
cp .env.example .env.local   # then set OPENROUTER_API_KEY
npm run db:setup             # migrations + seed 95 starter expressions
npm run dev
```

Open <http://localhost:3000>. The wall is at <http://localhost:3000/wall>. The health endpoint is at `/api/health`.

No Docker or PostgreSQL? See [Run without PostgreSQL](docs/configuration.md#run-without-postgresql).

## Configuration

The essentials:

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | **Required, server-only.** Never prefix with `NEXT_PUBLIC_`. |
| `OPENROUTER_MODEL` | **Required.** Any tool-capable OpenRouter chat model. `.env.example` and production use `deepseek/deepseek-v4.1-flash`. |
| `DATABASE_URL` | PostgreSQL connection string for expression retrieval and wall storage. |
| `BLOB_READ_WRITE_TOKEN` | Optional. Vercel Blob token for wall storage when `DATABASE_URL` is unset. |

All variables are documented in [`.env.example`](.env.example). For the full table, model switching, and no-database mode, see [docs/configuration.md](docs/configuration.md).

`/api/generate` is limited to **5 requests per minute** and **15 requests per rolling day** per client IP by default. Counts are kept in memory per instance.

## Scripts

```bash
npm run dev             # start the dev server
npm run build           # production build
npm run start           # run the production build
npm run lint            # eslint
npm run typecheck       # tsc --noEmit
npm test                # unit tests (integration test skips without TEST_DATABASE_URL)
npm run test:integration
npm run db:migrate      # apply SQL migrations
npm run db:seed         # seed expressions and embeddings
npm run db:seed:lexical # seed expressions without embeddings
npm run db:setup        # db:migrate + db:seed
```

## How it works

1. You write a thought. The drafting desk uses fixed dry, concise house defaults.
2. The agent reads the brief and calls one tool at a time: search, explore angles, write, evaluate, or refine.
3. It ranks the candidates and returns one main line plus a few alternatives, each with a short explanation.
4. The top line and original thought are published to the anonymous wall when a storage backend is configured.

The model decides the path; there is no fixed pipeline. Runs finish with a success, use a clarification, or return a typed error. The homepage keeps working while a run finishes if you browse to another page, and a toast links back to the results.

## Docs

| Doc | What is in it |
| --- | --- |
| [Architecture](docs/architecture.md) | Agent loop, tools, retrieval, scoring, limits, and failure behavior |
| [API](docs/api.md) | `/api/generate`, `/api/health`, and wall endpoints |
| [The wall](docs/wall.md) | Anonymous wall, storage backends, browser state, and skill export |
| [Database](docs/database.md) | Schema, migrations, seeding, and retrieval notes |
| [Configuration](docs/configuration.md) | Every environment variable, model switching, and no-database mode |
| [Deployment](docs/deployment.md) | Vercel production setup and environment |
| [Development](docs/development.md) | Tests, integration database, full project layout, and limitations |

## Project layout

```text
app/          Next.js pages and API routes
components/   UI components
lib/          agent runtime, providers, retrieval, wall storage, config
db/           SQL migrations and seed expressions
scripts/      migrate and seed CLIs
tests/        unit, provider, retrieval, and integration tests
public/       OG image and Sideways icons
docs/         project documentation
```

See [Development](docs/development.md#project-layout) for the full tree.

## Notes

- Stack: Next.js 16 (App Router), React 19, TypeScript, OpenRouter, PostgreSQL 16 + pgvector, Vercel Blob fallback, Zod, Vitest, plain CSS.
- This repository is public. Keep secrets in `.env.local` or Vercel environment variables only; never commit real keys or connection strings.
