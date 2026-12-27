# Sideways

**Say it sideways.** Sideways is an agentic comparison generator for lines that make a point: similes, metaphors, analogies, and one-liners that are funny, dark, clever, poetic, sarcastic, savage, absurd, warm, or smart.

Throw in a person, object, feeling, opinion, or very specific situation. Pick a vibe and a setting, and Sideways runs a real tool-using agent: it reads the subtext, searches a curated expression library, explores unusual conceptual angles, writes candidates, evaluates them, refines weak spots, and ranks the shortlist.

The creative target is the pleasure of a great TV presenter's aside — an ordinary subject connected to something it has no business being next to, delivered with a straight face. The app does not imitate any presenter or show; it aims for the underlying craft: unexpected connections, precise observation, exaggeration, absurdity, and timing.

- Live site: <https://sideways.carboralabs.com>
- Source code: <https://github.com/nicemit/sideways> (public)

## Stack

- **Next.js 16** (App Router), **React 19**, **TypeScript**
- **OpenRouter** for chat, structured JSON generation, and embeddings
- **PostgreSQL 16 + pgvector** for expression retrieval and optional wall storage
- **Vercel Blob** as the fallback anonymous wall store when no database is connected
- **pg** with explicit SQL and a small migration runner — no ORM
- **Zod** for every boundary: API input, tool arguments, model JSON
- **Vitest** for unit and database integration tests
- **Plain CSS** design system, responsive, no runtime UI framework
- Deployed on **Vercel** at `sideways.carboralabs.com`

The project intentionally uses a lightweight custom agent runtime rather than LangChain, the Vercel AI SDK, or a multi-agent framework. The control we need is narrow and explicit: validate every tool call, enforce a shared budget, handle timeouts, distinguish retrieved from generated text, and make the loop deterministic enough to test.

## Quick start

Prerequisites: Node.js 20.9+ (24 recommended), npm, and Docker (for the local PostgreSQL + pgvector database).

```bash
# 1. Install dependencies
npm install

# 2. Start PostgreSQL 16 with pgvector (port 5433)
docker compose up -d db

# 3. Configure the app
cp .env.example .env.local
# Open .env.local and set OPENROUTER_API_KEY.
# OPENROUTER_MODEL is already set to deepseek/deepseek-v4.1-flash in .env.example.

# 4. Create the schema (expressions + wall table) and seed 95 starter expressions
npm run db:migrate
npm run db:seed
# Or run both with: npm run db:setup

# 5. Run
npm run dev
```

Open <http://localhost:3000>. The wall is at <http://localhost:3000/wall>.

The scripts and Next.js load `.env.local` automatically. The health endpoint at `/api/health` reports whether OpenRouter is configured and whether PostgreSQL is reachable. It never returns either secret.

### Run without PostgreSQL (optional)

You can skip Docker and the database for a quick local UI or agent test:

```bash
cp .env.example .env.local
# Set OPENROUTER_API_KEY.
# Remove or leave DATABASE_URL empty.
# Optionally set BLOB_READ_WRITE_TOKEN to test the wall with a Vercel Blob store.
npm run dev
```

Without a database, the agent still writes comparisons from the brief alone (library search degrades gracefully), and history and drafts stay in the browser. The wall shows its unavailable state unless `BLOB_READ_WRITE_TOKEN` is set. Leave `DATABASE_URL` empty in that case: the wall selects PostgreSQL whenever `DATABASE_URL` is non-empty.

### Seed without embeddings

If you do not want to spend embedding calls yet, this inserts the library with lexical search only:

```bash
npm run db:seed:lexical
```

Semantic search stays empty until you run `npm run db:seed` with `OPENROUTER_API_KEY` set. The agent still works with an empty or partially embedded library.

### Seeding and startup notes

Seeding is an explicit setup command, never part of `next dev`, `next build`, or `next start`.

- The 95 seed expressions are **static, authored TypeScript** in `db/seed/expressions.ts`. They are not generated through repeated LLM calls.
- Embeddings are generated in **batches of 24** (four OpenRouter requests for the current library), not one request per expression.
- Re-running the seed is idempotent. Fresh embeddings are reused; `--reembed` forces a full re-embed (`npm run db:seed -- --reembed`).
- `npm run db:seed` is only required for initial setup or when you intentionally change the library/embedding model.

### Does retrieval earn its complexity?

Keep the current scope, but do not expand it for show. In observed runs, search adds roughly **1.1–1.4s**, returns six references, and registers at most two library candidates per search. Generated lines usually dominate the final shortlist, but an adapted library line occasionally makes it through (for example, a supply-officer comparison built from the group-project seed line). The library is inspiration and provenance, not the main event.

The smallest sensible improvements, which are implemented here, are: reuse fresh embeddings, batch embedding calls, log timings, cap registered library candidates, and degrade to lexical/generated-only when the database or embeddings are unavailable. If retrieval is ever shown not to improve blind evaluations, the next step should be to measure and prune — not to add a larger dataset.

## Environment variables

All variables are documented in [`.env.example`](.env.example). Never commit `.env.local`; it is gitignored. The important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | — | **Required, server-only.** Never prefix with `NEXT_PUBLIC_`. |
| `OPENROUTER_MODEL` | — (required) | Any tool-capable OpenRouter chat model. `.env.example` and production use `deepseek/deepseek-v4.1-flash`; there is no hardcoded fallback in app config. |
| `OPENROUTER_BASE_URL` | `https://openrouter.ai/api/v1` | OpenRouter-compatible base URL. |
| `OPENROUTER_APP_NAME` | `Sideways` | Optional OpenRouter attribution header. |
| `OPENROUTER_APP_URL` | — | Optional OpenRouter attribution header. Production sets `https://sideways.carboralabs.com`. |
| `OPENROUTER_REASONING_EFFORT` | `none` | `none`, `low`, `medium`, or `high` for the planning loop. Structured JSON calls use `none` for latency and output reliability. |
| `OPENROUTER_EMBEDDING_MODEL` | `openai/text-embedding-3-small` | Semantic embeddings. |
| `OPENROUTER_EMBEDDING_DIMENSIONS` | `1536` | Must match the `vector(1536)` column. |
| `OPENROUTER_REQUEST_TIMEOUT_MS` | `60000` | Per-provider HTTP call timeout. |
| `DATABASE_URL` | — | PostgreSQL connection string. Used for expression retrieval and the wall's PostgreSQL backend. |
| `DATABASE_SSL` | `false` | Set to `true` for managed databases that require TLS. |
| `BLOB_READ_WRITE_TOKEN` | — | Vercel Blob token. Enables the wall's Blob backend when `DATABASE_URL` is unset. Injected automatically on Vercel when a Blob store is connected. |
| `AGENT_MAX_ITERATIONS` | `8` | Maximum outer planning turns. |
| `AGENT_MAX_TOOL_CALLS` | `12` | Maximum tool executions per run. |
| `AGENT_MAX_MODEL_CALLS` | `18` | Outer planning + nested tool model calls + finalizer. |
| `AGENT_TIMEOUT_MS` | `120000` | Whole-run deadline. Research stops early to reserve time for the final edit. |
| `AGENT_TOOL_TIMEOUT_MS` | `45000` | Per-tool deadline. |
| `AGENT_MAX_RESULTS` | `5` | Maximum shortlist size. |
| `RATE_LIMIT_MAX_REQUESTS` | `10` | Per-instance `/api/generate` requests per window. |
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

After a successful run, the top comparison line and the original thought are published to the anonymous wall when a wall backend is configured.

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
- Wall publish failure → generation still returns its result; the publish error is logged.
- Finalizer failure → deterministic selection from the candidate pool, marked `partial`.
- No usable candidates → `422 NO_RESULTS`.

### Generation and browser state

- **Draft inputs survive navigation:** the thought, tone, setting, effect, length, and manual-effect flag live in a client store and are mirrored to `sessionStorage` (`sideways.draft.v1`). They survive client-side navigation and page refresh.
- **Generation runs across pages:** "Find the words" starts the request in the global store, not a component effect. You can navigate to `/how-it-works`, `/why`, or `/wall` while it runs. When it finishes, a toast appears with a link to open or scroll to the results on the homepage.
- **History is browser-local:** up to 50 completed generations are stored in `localStorage` (`sideways.history.v1`) and can be restored or cleared from the homepage.
- **No server-side run persistence:** prompts, full candidate pools, and traces are not saved server-side. Only the top line and original thought are published to the public wall (if a wall backend is configured).
- **Returning visitors:** a `localStorage` visit marker enables a featured line from the wall on the homepage. Toggles on the wall page control whether the featured line and the thought suggestions appear on the homepage (`sideways.featured.hidden.v1`, `sideways.suggestions.hidden.v1`).

## API

### `POST /api/generate`

Request body:

```json
{
  "idea": "Describe someone who works extremely hard but never gets promoted.",
  "tone": "dark",
  "context": "workplace",
  "effect": "laugh",
  "length": "balanced",
  "avoid": [],
  "variation": "optional-client-token"
}
```

- `idea`: 8–600 characters.
- `tone`: one of `funny`, `dark`, `clever`, `poetic`, `sarcastic`, `savage`, `absurd`, `intelligent`, `warm`.
- `context`: one of `workplace`, `dating`, `social`, `family`, `creative`, `storytelling`, `everyday`, `professional`.
- `effect`: one of `laugh`, `think`, `roast`, `picture`, `impress`, `persuade`.
- `length`: one of `very-short`, `short`, `balanced` (default), `long`, `very-long`.
- `avoid`: optional list of up to 20 earlier lines to avoid on regeneration.
- `variation`: optional client token to vary regenerations.

The response is `text/event-stream` with:

- `event: trace` — sanitized progress events (tool names, summaries, counts, durations). The homepage uses the current step message in its waiting state and ignores the rest.
- `event: result` — the final JSON object with `status`, `summary`, `comparisons`, `meta`, `trace`, and a compact `ledger` of turns, redacted tool arguments, outcomes, recoveries, stop reason, and finalization mode.
- `event: error` — `{ "error": { "code": "...", "message": "..." } }`.

Plain JSON errors are returned before streaming starts (validation, configuration, rate limit). `GET /api/generate` is a small readiness probe.

### `GET /api/health`

Returns `status` (`ok` or `degraded`), database reachability, and OpenRouter configuration state (including the model name from `OPENROUTER_MODEL`). No API key, connection string, or internal error detail is exposed.

### `GET /api/lines`

Lists wall lines. Query parameters:

- `sort`: `top` (most liked, default) or `new` (newest first).
- `limit`: 1–50 (default 24).
- `offset`: 0–10000 (default 0).

Response: `{ lines, total, sort, limit, offset, available }`. When no wall backend is configured or the store fails, it returns an empty list with `available: false`.

### `POST /api/lines/[id]/like`

Increments a line's like counter and returns `{ id, likeCount }`. Rate-limited to 120 likes per minute per client; returns `429` with `Retry-After` when exceeded, `404` for unknown IDs, and `503` when the wall is unavailable. Repeat likes in the same browser are prevented client-side with `localStorage` (`sideways.likes.v1`).

## Database

```text
db/migrations/001_init.sql          expressions schema, FTS generated column, GIN + HNSW indexes
db/migrations/002_generated_lines.sql  anonymous wall table sideways_lines
db/seed/expressions.ts              95 authored starter expressions across tones/contexts
scripts/migrate.ts                  checksum-aware migration runner with advisory lock
scripts/seed.ts                     idempotent upsert + OpenRouter embedding batches
```

Useful commands:

```bash
npm run db:migrate
npm run db:seed
npm run db:seed:lexical
npm run db:setup          # db:migrate + db:seed
```

The seed row is unique on `text`, so re-running is safe. Embeddings are only regenerated when missing, stale for the current embedding model, or `--reembed` is passed. The wall table is also ensured by the wall repository on first use, and `npm run db:migrate` creates it from `002_generated_lines.sql`.

## The wall

- **Anonymous public wall at `/wall`:** successful generations publish their **top comparison line** and the original thought, tone, context, effect, and length. No user identity is stored.
- **One line per thought:** only the top comparison is published, and the wall keeps one line for each original thought. If the same thought or exact line already exists, nothing new is inserted. Existing duplicates are collapsed on read (and in the Blob snapshot), keeping the most-liked line for each thought.
- **Sorting and pagination:** sort by **Most liked** or **Newest**, with numbered pagination at **10 lines per page**. The first page is server-rendered; other pages and sort changes fetch only that page from `/api/lines`.
- **Likes:** heart like button stored on the line counter; unlike history is not stored, and repeat likes are prevented per browser in `localStorage`.
- **Storage backends:** the wall uses the PostgreSQL table `sideways_lines` when `DATABASE_URL` is configured. Otherwise it uses a connected private Vercel Blob store (`BLOB_READ_WRITE_TOKEN`, provisioned as the `sideways-wall` store on Vercel) with a small JSON document at `sideways-wall/lines.json` and read-modify-write updates. With neither configured, the app still works and the wall shows an unavailable state.
- **Homepage connections:** returning visitors see a featured line from the wall below the hero, with a like button, a `hide` control, and a link to `/wall`. The wall page has toggles for the featured line and the thought suggestions. The homepage also has a **Start from** suggestions section with shuffle/hide controls.

## Sideways agent skill export

The results Export menu has **Copy Sideways skill** and **Download Sideways skill**, producing a standalone `SKILL.md` with `name: sideways` frontmatter, when-to-use guidance, workflow, output contract, tone/length guidance, and the current generation as a worked example so an agent can use it directly. A standard Markdown export of the generation is also available.

## Tests

```bash
npm test          # unit, agent loop, provider, wall, history, export, generation-store tests
npm run lint
npm run typecheck
npm run build
```

The unit suite covers the agent loop, tool decisions and stopping conditions, argument validation, malformed/unknown tool calls, iteration and tool-call limits, deadline handling, provider failure fallback, clarification, retrieval fusion/degradation, tool provenance/deduplication/scoring, OpenRouter structured-output repair, history, generation-store background completion and draft persistence, wall deduplication, and skill export. The database integration test is skipped automatically when `TEST_DATABASE_URL` is not set.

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
  page.tsx                   homepage: hero, featured wall line, generator, results, history
  wall/page.tsx              server-rendered wall page with client pagination and toggles
  why/page.tsx               "why I made this" static page
  how-it-works/page.tsx      static explanation page + agent-loop hero animation
  layout.tsx                 metadata, OG/Twitter, JSON-LD, global toast host
  globals.css                warm editorial design system
  robots.ts, sitemap.ts      SEO routes
  api/generate/route.ts      SSE endpoint, config, rate limit, wall publish, abort handling
  api/health/route.ts        readiness/health
  api/lines/route.ts         wall listing (sort/limit/offset)
  api/lines/[id]/like/route.ts  wall like endpoint
components/
  generator.tsx              prompt, controls, async generation, results, export menu
  history.tsx                browser-local history list
  inspiration.tsx            "Start from" thought suggestions
  comparison-line.tsx        quote + one-click copy
  generation-toaster.tsx     global completion/error toast
  featured-line.tsx          returning-visitor featured wall line
  wall.tsx                   wall list, sorting, pagination, like buttons
  like-button.tsx            heart like button
  home-prefs.tsx             homepage display toggles
  how-agent.tsx              animated agent-loop hero for /how-it-works
  reveal.tsx                 scroll reveal wrapper
  site-header.tsx            shared header and footer
  dropdown.tsx, wheel-mark.tsx, github-icon.tsx
lib/
  agent/                     runtime, prompts, schemas, tools, budget, ledger
  model/                     provider interface + OpenRouter implementation
  retrieval/                 repository, hybrid service, types
  db/                        pool and health helpers
  wall/                      store dispatch, Postgres + Blob backends, dedupe, client prefs, types
  domain/options.ts          tones, contexts, effects, lengths, labels
  api/schemas.ts             request validation
  config.ts                  typed environment config
  generation-store.ts        global draft/request/result/notice store
  history.ts                 localStorage history helpers
  export.ts                  Markdown + Sideways SKILL.md builders
  inspiration.ts             suggestion prompts
  site.ts                    canonical URL, SEO strings, GitHub links
  text.ts, rate-limit.ts, errors.ts, logger.ts
db/migrations/               SQL migrations (expressions + wall)
db/seed/expressions.ts       authored expression library
scripts/                     migrate + seed CLIs
tests/                       unit, provider, wall, history, export, retrieval, integration
public/                      OG image and Sideways icons
docker-compose.yml           local PostgreSQL 16 + pgvector on port 5433
.env.example                 documented environment template
```

## Design decisions and assumptions

- **No auth, billing, marketplace, or multi-agent orchestration.** History and drafts are browser-local; successful runs publish only the top line, original thought, and tone/context/effect/length metadata to the anonymous wall when a wall backend is configured. Prompts, full candidate pools, traces, and user identity are not stored server-side.
- **The homepage is a playground, not a dashboard.** Tone, length, setting, and effect are picked before the run; scores and provenance stay in the payload while the UI shows readable lines. The effect drives evaluation weights and the prompt, and changing tone selects a sensible default effect until the user overrides it.
- **SSE instead of polling** so progress arrives as sanitized trace events and the final result is one payload. The homepage shows the current trace step message during the waiting state and keeps detailed traces out of the main experience.
- **PostgreSQL rather than a vector-only store** because full-text search and vectors live together, and the MVP does not need a separate search service. The wall can use PostgreSQL or fall back to Vercel Blob so the deployed demo works without a managed database.
- **Server-only intelligence.** The browser never receives the OpenRouter key or system prompts. The agent makes no model calls from the client.
- **One bounded repair retry** for structured JSON is included in the provider, in addition to one format fallback for models that reject `json_schema`. This is intentionally bounded so a bad provider response cannot cause an unbounded loop.
- **Fixed embedding dimension** (1536). Supporting multiple dimensions would require a schema migration and re-embedding strategy; that is documented rather than half-implemented.
- **Seed content is authored for this project** and is treated as raw material, not as automatically authoritative. The evaluator can reject it.

## Known limitations

- A full run performs several sequential model calls, so latency is typically 20–75 seconds and can approach the configured deadline on slower providers.
- The rate limiter is in-memory and per instance. A multi-instance deployment should add a shared limiter at the edge or in Redis.
- The Blob wall backend uses read-modify-write on one JSON document. It is fine for small traffic, but concurrent writes can race; use PostgreSQL for a busy public wall.
- There is no admin UI for the expression library; use SQL or extend the seed script.
- Model behavior varies. The runtime validates structure and provenance, but editorial judgment comes from the model, with deterministic repetition and score penalties as guardrails.
- `npm audit` currently reports transitive dev-tooling advisories (`vite`, `cross-spawn`, etc.); they are not production runtime dependencies.

## Deployment notes

Production is deployed on Vercel from the public GitHub repository <https://github.com/nicemit/sideways>, production branch `main`, with the custom domain <https://sideways.carboralabs.com>. Pushes to `main` auto-deploy to production.

1. Import `nicemit/sideways` in Vercel as a Next.js project (root directory = repository root).
2. Add the environment variables in Vercel for Production:
   - `OPENROUTER_API_KEY` (sensitive)
   - `OPENROUTER_MODEL` (current production model: `deepseek/deepseek-v4.1-flash`)
   - `OPENROUTER_APP_NAME=Sideways`
   - `OPENROUTER_APP_URL=https://sideways.carboralabs.com`
   - Optionally `OPENROUTER_BASE_URL` and database settings.
3. Connect a private Vercel Blob store (`sideways-wall`) to the project. Vercel injects `BLOB_READ_WRITE_TOKEN`; the wall uses it when `DATABASE_URL` is not set.
4. Add `sideways.carboralabs.com` as a custom domain on the Vercel project and create the DNS record Vercel shows (for this subdomain, a CNAME pointing at Vercel's DNS target).
5. For PostgreSQL wall storage and pgvector expression retrieval, attach a managed PostgreSQL database with the `vector` extension, set `DATABASE_URL` / `DATABASE_SSL`, and run `npm run db:migrate` and `npm run db:seed` against that database. Without a database the app still generates comparisons and the wall uses Blob; expression-library search degrades gracefully.

The generation route sets `maxDuration = 150`. Put a shared rate limiter in front of `/api/generate` for public traffic at scale.

This repository is public. Keep secrets in `.env.local` or Vercel environment variables only; never commit real keys or connection strings.
