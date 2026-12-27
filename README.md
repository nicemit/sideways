# Sideways

**Say it sideways.** Sideways is an agentic comparison generator for lines that make a point: similes, metaphors, analogies, and one-liners that are funny, dark, clever, poetic, sarcastic, savage, absurd, warm, or smart.

Throw in a person, object, feeling, opinion, or very specific situation. Pick a vibe and a setting, and Sideways runs a real tool-using agent: it reads the subtext, searches a curated expression library, explores unusual conceptual angles, writes candidates, evaluates them, refines weak spots, and ranks the shortlist.

The creative target is the pleasure of a great TV presenter's aside — an ordinary subject connected to something it has no business being next to, delivered with a straight face. The app does not imitate any presenter or show; it aims for the underlying craft: unexpected connections, precise observation, exaggeration, absurdity, and timing.

## Stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**
- **PostgreSQL 16 + pgvector** for expression retrieval
- **OpenRouter** for chat, structured JSON generation, and embeddings
- **pg** with explicit SQL and a small migration runner — no ORM
- **Zod** for every boundary: API input, tool arguments, model JSON
- **Vitest** for unit and database integration tests
- **Plain CSS** design system, responsive, no runtime UI framework

The project intentionally uses a lightweight custom agent runtime rather than LangChain, the Vercel AI SDK, or a multi-agent framework. The control we need is narrow and explicit: validate every tool call, enforce a shared budget, handle timeouts, distinguish retrieved from generated text, and make the loop deterministic enough to test.

## Quick start

Prerequisites: Node.js 20.9+ (24 recommended), npm, Docker.

```bash
# 1. Install dependencies
npm install

# 2. Start PostgreSQL with pgvector
docker compose up -d db

# 3. Configure the app
cp .env.example .env.local
# Set OPENROUTER_API_KEY in .env.local

# 4. Create the schema and seed 95 starter expressions
npm run db:migrate
npm run db:seed

# 5. Run
npm run dev
```

Open <http://localhost:3000>.

The health endpoint at `/api/health` reports whether OpenRouter is configured and whether PostgreSQL is reachable. It never returns either secret.

### Seed without embeddings

If you do not want to spend embedding calls yet, this inserts the library with lexical search only:

```bash
npm run db:seed:lexical
```

Semantic search will stay empty until you run `npm run db:seed` with `OPENROUTER_API_KEY` set. The agent still works with an empty or partially embedded library.

### Seeding and startup notes

Seeding is an explicit setup command, never part of `next dev`, `next build`, or `next start`.

- The 95 seed expressions are **static, authored TypeScript** in `db/seed/expressions.ts`. They are not generated through repeated LLM calls.
- Embeddings are generated in **batches of 24** (four OpenRouter requests for the current library), not one request per expression.
- Re-running the seed is idempotent. Fresh embeddings are reused; an idempotent run on this workspace took about **1s** because it made zero embedding calls.
- A forced full re-embed of all 95 expressions took **10.94s** locally, including four embedding calls and 95 upserts. The seed now logs per-batch and total timings.
- The long initial build session was implementation and live agent iteration, not the seed step. Seeding should not take an hour.
- `npm run db:seed` is only required for initial setup or when you intentionally change the library/embedding model.

### Does retrieval earn its complexity?

Keep the current scope, but do not expand it for show. In observed runs, search adds roughly **1.1–1.4s**, returns six references, and registers at most two library candidates per search. Generated lines usually dominate the final shortlist, but an adapted library line occasionally makes it through (for example, a supply-officer comparison built from the group-project seed line). The library is inspiration and provenance, not the main event.

The smallest sensible improvements, which are implemented here, are: reuse fresh embeddings, batch embedding calls, log timings, cap registered library candidates, and degrade to lexical/generated-only when the database or embeddings are unavailable. If retrieval is ever shown not to improve blind evaluations, the next step should be to measure and prune — not to add a larger dataset.

## Environment variables

All variables are documented in [`.env.example`](.env.example). The important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | — | **Required, server-only.** Never prefix with `NEXT_PUBLIC_`. |
| `OPENROUTER_MODEL` | — (required) | Any tool-capable OpenRouter chat model. Current production model: `deepseek/deepseek-v4.1-flash`, configured only through this environment variable (no hardcoded fallback). |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter-compatible base URL. |
| `OPENROUTER_REASONING_EFFORT` | `none` | `none`, `low`, `medium`, or `high` for the planning loop. Structured JSON calls use `none` for latency and output reliability. |
| `OPENROUTER_EMBEDDING_MODEL` | `openai/text-embedding-3-small` | Semantic embeddings. |
| `OPENROUTER_EMBEDDING_DIMENSIONS` | `1536` | Must match the `vector(1536)` column. |
| `OPENROUTER_REQUEST_TIMEOUT_MS` | `60000` | Per-provider HTTP call timeout. |
| `DATABASE_URL` | — | PostgreSQL connection string. |
| `DATABASE_SSL` | `false` | Set to `true` for managed databases that require TLS. |
| `AGENT_MAX_ITERATIONS` | `8` | Maximum outer planning turns. |
| `AGENT_MAX_TOOL_CALLS` | `12` | Maximum tool executions per run. |
| `AGENT_MAX_MODEL_CALLS` | `18` | Outer planning + nested tool model calls + finalizer. |
| `AGENT_TIMEOUT_MS` | `120000` | Whole-run deadline. Research stops early to reserve time for the final edit. |
| `AGENT_TOOL_TIMEOUT_MS` | `45000` | Per-tool deadline. |
| `AGENT_MAX_RESULTS` | `5` | Maximum shortlist size. |
| `RATE_LIMIT_MAX_REQUESTS` | `10` | Per-instance requests per window. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, or `silent`. |

### Switching OpenRouter models

The model is loaded from the `OPENROUTER_MODEL` environment variable and has no hardcoded fallback in `lib/config.ts`. Current production model: `deepseek/deepseek-v4.1-flash` (set in Vercel Production environment variables).

Change only configuration:

```env
OPENROUTER_MODEL=anthropic/claude-sonnet-4.6
```

No application code changes are required. The provider uses OpenRouter's OpenAI-compatible chat, tool-call, structured-output, and embedding APIs and requests providers that support the parameters in use.

Notes:

- The model must support tool calling and structured JSON. Providers that do not support the requested parameters are excluded by OpenRouter routing.
- Embedding models and dimensions are separate. If you change `OPENROUTER_EMBEDDING_DIMENSIONS`, update `db/migrations/001_init.sql` in a new migration, then re-embed the library. If you change only the embedding model with the same dimensions, run `npm run db:seed -- --reembed` (or `npm run db:seed`; stale embeddings are ignored and regenerated automatically).
- Reasoning effort applies to the outer agent. Structured calls deliberately use `none` because hidden reasoning tokens can consume the completion budget and cause truncated or empty JSON.

## How it works

```text
Browser (React)
  │  POST /api/generate (SSE)
  ▼
Agent runtime ──────────────────────────────────────────────┐
  │  1. Build brief + system prompt                          │
  │  2. model.chat(messages, tools)                          │
  │  3. If tool calls: validate args with Zod                │
  │     → execute tool with timeout                          │
  │     → append tool result                                 │
  │  4. Repeat until the model stops or a limit is reached   │
  │  5. Finalizer call with JSON schema                      │
  │     → validate IDs, scores, avoid-list, dedupe           │
  │     → sort strongest first                               │
  ▼                                                          │
OpenRouter (chat, tools, structured JSON, embeddings)       │
  │                                                          │
  ├── analyze_intent                                         │
  ├── search_expressions → PostgreSQL FTS + pgvector        │
  ├── explore_angles                                         │
  ├── generate_candidates                                    │
  ├── evaluate_candidates                                    │
  └── refine_candidates                                      │
                                                             │
Return: summary + comparisons + provenance + scores + trace ─┘
```

There is **no fixed pipeline**. The model sees the tool descriptions and decides what to do. A typical run is intent → one search → angles → write → evaluate → stop, but it can skip search, skip angles, refine, or ask a clarification when the brief genuinely cannot be interpreted. The prompt explicitly discourages reflexive tool calls and requires evaluation before final selection.

The runtime executes exactly **one tool call per model turn**. If a response contains extra tool calls, only the first runs; the rest receive a `TOOL_CALL_DEFERRED` result and must be re-requested after the model observes the first result. Deferred calls do not consume the tool-call budget.

### Tools

| Tool | Real work it performs |
| --- | --- |
| `analyze_intent` | LLM structured analysis: literal meaning, emotional core, tone guidance, 1–3 retrieval queries, clichés to avoid, clarification decision. |
| `search_expressions` | Hybrid PostgreSQL full-text + pgvector search, reciprocal-rank fusion, tone boost, empty-library and outage handling. Registers the top library references as retrievable candidates. |
| `explore_angles` | LLM generates distinct conceptual domains and specific vehicles; deterministically deduplicates domains. |
| `generate_candidates` | LLM writes candidates from the brief, intent, selected angles, and library inspirations. Enforces provenance, validates referenced IDs, strips formatting, rejects near-duplicates and avoid-list repeats. |
| `evaluate_candidates` | LLM scores relevance, originality, humor, tone fit, naturalness, and overall. Code validates IDs, clamps scores, computes a weighted score, runs deterministic near-duplicate detection, and downgrades/rejects repetitive lines. |
| `refine_candidates` | LLM rewrites weak candidates; code stores lineage and change notes, then requires the refinements to be evaluated. |

Retrieved library lines, substantial reworkings, and original lines are tracked separately as `retrieved`, `adapted`, and `generated`. The API keeps that provenance in the payload; the current homepage hides it so the lines stay the main event. Generated, adapted, and refined candidates must be evaluated before final selection; retrieved library lines may be used without evaluation. The finalizer may only use candidate IDs that exist in the runtime's pool; unknown IDs are discarded and the strongest eligible candidates are used as a fallback.

### Retrieval

`search_expressions` runs:

1. PostgreSQL full-text search (`websearch_to_tsquery`, `ts_rank_cd`, GIN index).
2. pgvector cosine similarity over 1536-dimensional embeddings (HNSW index), filtered to the current embedding model.
3. Reciprocal rank fusion (k=60, semantic weight 1.15, lexical weight 1.0) plus a small tone-tag boost.

Either retriever can fail without taking down the request. If the table is empty, the service skips the embedding call and tells the agent to write from scratch. If PostgreSQL is unavailable, the tool returns a degraded result and generation continues.

### Evaluation and ranking

Each dimension is scored 0–10. The weighted score uses effect-specific weights (humor matters more for laughs/roasts; relevance and originality matter more for "make them think"), blends 78% dimensional average with 22% holistic score, and subtracts a deterministic penalty for near-duplicates. Verdicts are downgraded when repetition crosses a threshold. The shortlist is sorted by this score so the strongest line appears first.

### Limits and stopping

A run stops when any of these happens:

- The model returns no tool calls (normal editorial stop).
- `AGENT_MAX_ITERATIONS` is reached.
- `AGENT_MAX_TOOL_CALLS` is reached.
- `AGENT_MAX_MODEL_CALLS` is reached.
- `AGENT_TIMEOUT_MS` is reached.
- The runtime reserves the last portion of the deadline for the final editing pass.
- The client disconnects.

Additional runtime gates:
- At most two expression searches per run (`SEARCH_LIMIT` on the third).
- One bounded evaluation-recovery turn when generated, adapted, or refined candidates are unevaluated.
- One bounded commentary-regeneration turn after a `leaked_commentary` rejection, budget permitting.
- Unevaluated generated/adapted/refined candidates are never selected by the finalizer or deterministic fallback.

Tool arguments are parsed from JSON, validated against a strict Zod schema, and only then executed. Unknown tool names, malformed JSON, unknown IDs, and invalid ranges are fed back to the model as tool errors, not trusted or executed. Every tool is aborted on timeout. Provider calls have their own timeout plus bounded network retries; structured JSON gets one deterministic repair attempt if the first response is empty, truncated, or invalid. If the planning model fails after candidates exist, the runtime still produces a partial result from the evaluated pool. If nothing exists, it returns a typed error.

### Failure behavior

- Invalid input → `400` with a field-level message.
- Missing server key → `503` with setup guidance.
- Rate limit → `429` with `Retry-After`.
- Provider auth/rate/timeout → typed public error; secrets and stack traces are never returned.
- Empty library / database outage → the agent continues without retrieval and the trace records the degradation.
- Finalizer failure → deterministic selection from the candidate pool, marked `partial`.
- No usable candidates → `422 NO_RESULTS`.

## API

### `POST /api/generate`

Request body:

```json
{
  "idea": "Describe someone who works extremely hard but never gets promoted.",
  "tone": "dark",
  "context": "workplace",
  "effect": "laugh",
  "avoid": [],
  "variation": "optional-client-token"
}
```

The response is `text/event-stream` with:

- `event: trace` — sanitized progress events available to clients that want a more detailed timeline. The current homepage ignores them and shows its own lightweight loading copy.
- `event: result` — the final JSON object with `status`, `summary`, `comparisons`, `meta`, `trace`, and a compact `ledger` of turns, redacted tool arguments, outcomes, recoveries, stop reason, and finalization mode.
- `event: error` — `{ "error": { "code": "...", "message": "..." } }`.

Plain JSON errors are returned before streaming starts (validation, configuration, rate limit).

### `GET /api/health`

Returns database reachability and OpenRouter configuration state. No API key, connection string, or internal error detail is exposed.

## Database

```text
db/migrations/001_init.sql   schema, FTS trigger column, GIN indexes, HNSW index
db/seed/expressions.ts       95 authored starter expressions across tones/contexts
scripts/migrate.ts           checksum-aware migration runner with advisory lock
scripts/seed.ts              idempotent upsert + OpenRouter embedding batches
```

Useful commands:

```bash
npm run db:migrate
npm run db:seed
npm run db:seed:lexical
npm run db:setup
```

The seed row is unique on `text`, so re-running is safe. Embeddings are only regenerated when missing, stale for the current embedding model, or `--reembed` is passed.

## The wall and agent skill export

- **Anonymous public wall:** successful generations publish their top comparison line and original thought to the anonymous wall at `/wall`, along with its tone and length labels. The wall keeps one line for each thought. No user identity is stored; each line has a like counter and the wall can be sorted by most liked or newest, with numbered pagination (10 lines per page). Lines are deduplicated by text. On the home page, returning visitors (a `localStorage` visit marker) see a featured line from the wall below the hero with a like button, a `hide` control, and links through to `/wall`. The wall page has animated "Show on homepage" toggles for the featured wall line and the thought suggestions (the suggestions section itself also has a Hide/Show suggestions toggle on the home page).
- **Storage backends:** the wall uses PostgreSQL table `sideways_lines` (see `db/migrations/002_generated_lines.sql`) when `DATABASE_URL` is configured. Otherwise it uses the connected private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`, provisioned as the `sideways-wall` store on Vercel) with a small JSON document and read-modify-write updates. With neither configured, the app still works and the wall shows an unavailable state.
- **API:** `GET /api/lines?sort=top|new&limit=24&offset=0` lists wall lines; `POST /api/lines/[id]/like` increments a line's like counter (browser-side `localStorage` prevents repeat likes in the same browser).
- **Sideways agent skill export:** the results Export menu includes **Download Sideways skill** (and copy), producing a standalone `SKILL.md` with `name: sideways` frontmatter, when-to-use guidance, workflow, output contract, tone/length guidance, and the current generation as a worked example so an agent can use it directly.

## Tests

```bash
npm test          # unit + agent loop + provider tests
npm run lint
npm run typecheck
npm run build
```

The unit suite covers the agent loop, tool decisions and stopping conditions, argument validation, malformed/unknown tool calls, iteration and tool-call limits, deadline handling, provider failure fallback, clarification, retrieval fusion/degradation, tool provenance/deduplication/scoring, and OpenRouter structured-output repair.

Database integration tests use a separate test database:

```bash
docker exec sideways-postgres psql -U postgres -c 'CREATE DATABASE sideways_test'
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/sideways_test npm run db:migrate
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/sideways_test npm run test:integration
```

They insert temporary rows, verify both FTS and pgvector ordering, and clean up.

## Project layout

```text
app/
  api/generate/route.ts      SSE endpoint, config, rate limit, abort handling
  api/health/route.ts        readiness/health
  page.tsx                   single-column homepage
  globals.css                warm editorial design system
components/
  generator.tsx              prompt, tone controls, SSE, results
  comparison-line.tsx        quote + one-click copy
lib/
  agent/                     runtime, prompts, schemas, tools, budget
  model/                     provider interface + OpenRouter implementation
  retrieval/                 repository, hybrid service, types
  db/                        pool and health helpers
  domain/options.ts          tones, contexts, effects, labels
  api/schemas.ts             request validation
  config.ts                  typed environment config
  rate-limit.ts              per-instance sliding window
  errors.ts, logger.ts       typed errors + structured logs
db/                          migration + seed content
scripts/                     migrate + seed CLIs
tests/                       unit, provider, retrieval, integration
```

## Design decisions and assumptions

- **No auth, billing, marketplace, or multi-agent orchestration** in V1, per scope. Runs are not persisted; prompts and generated text are not stored server-side.
- **Tone is the only required creative control; setting and effect live under "More options."** The effect still drives evaluation weights and the agent prompt, but most users only need a vibe. Changing the vibe selects a sensible default effect until the user overrides it.
- **Scores are kept in the payload but hidden from the result list.** The shortlist is already ranked; raw editor numbers made the product feel like a writing dashboard instead of a playground.
- **SSE instead of polling** so results can stream in as one final payload after a lightweight waiting state. Trace events remain sanitized (tool names, summaries, counts, durations) and are available for a future optional “how it was made” view, but the homepage deliberately keeps them out of the main experience.
- **PostgreSQL rather than a vector-only store** because full-text search and vectors live together, and the MVP does not need a separate search service.
- **Server-only intelligence.** The browser never receives the OpenRouter key or system prompts. The agent makes no model calls from the client.
- **One bounded repair retry** for structured JSON is included in the provider, in addition to one format fallback for models that reject `json_schema`. This is intentionally bounded so a bad provider response cannot cause an unbounded loop.
- **Fixed embedding dimension in V1** (1536). Supporting multiple dimensions would require a schema migration and re-embedding strategy; that is documented rather than half-implemented.
- **Seed content is authored for this project** and is treated as raw material, not as automatically authoritative. The evaluator can reject it.

## Known limitations

- A full run performs several sequential model calls, so latency is typically 20–75 seconds and can approach the configured deadline on slower providers.
- The rate limiter is in-memory and per instance. A multi-instance deployment should add a shared limiter at the edge or in Redis.
- There is no admin UI for the expression library; use SQL or extend the seed script.
- Model behavior varies. The runtime validates structure and provenance, but editorial judgment comes from the model, with deterministic repetition and score penalties as guardrails.

## Deployment notes

Production is deployed on Vercel from the private GitHub repository `nicemit/sideways`, production branch `main`, with the custom domain `sideways.carboralabs.com`.

1. Import `nicemit/sideways` in Vercel as a Next.js project (root directory = repository root).
2. Add the environment variables in Vercel for Production: `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` are required (current production model: `deepseek/deepseek-v4.1-flash`, set through the env var, not hardcoded). Also set `OPENROUTER_APP_NAME=Sideways`, `OPENROUTER_APP_URL=https://sideways.carboralabs.com`, and optionally `OPENROUTER_BASE_URL` and database settings.
3. Add `sideways.carboralabs.com` as a custom domain on the Vercel project and create the DNS record Vercel shows (for this subdomain that is normally a CNAME record pointing at Vercel's DNS target).
4. The anonymous wall is already backed by the connected private Vercel Blob store `sideways-wall` (fallback backend). For PostgreSQL wall storage and pgvector expression retrieval, use a managed PostgreSQL database with the `vector` extension, set `DATABASE_URL` / `DATABASE_SSL`, and run `npm run db:migrate` and `npm run db:seed` against that database. Without a database the app still generates comparisons and the wall uses Blob; expression-library search degrades gracefully.

The generation route sets `maxDuration = 150`. Put a shared rate limiter in front of `/api/generate` for public traffic at scale.
