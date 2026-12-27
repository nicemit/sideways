# Development

## Tests

```bash
npm test          # unit, agent loop, provider, wall, history, export, generation-store tests
npm run lint
npm run typecheck
npm run build
```

The unit suite covers the agent loop, tool decisions and stopping conditions, argument validation, malformed/unknown tool calls, iteration and tool-call limits, deadline handling, provider failure fallback, clarification, retrieval fusion/degradation, tool provenance/deduplication/scoring, OpenRouter structured-output repair, history, generation-store background completion and draft persistence, wall deduplication, and skill export. The database integration test is skipped automatically when `TEST_DATABASE_URL` is not set.

## Database integration tests

Use a separate test database:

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
docs/                        project documentation
docker-compose.yml           local PostgreSQL 16 + pgvector on port 5433
.env.example                 documented environment template
```

## Known limitations

- A full run performs several sequential model calls, so latency is typically 20–75 seconds and can approach the configured deadline on slower providers.
- The `/api/generate` limiter is in-memory and per instance (5 requests/minute and 15 requests per rolling day per IP by default). Counts reset on cold starts and are not shared across instances; a multi-instance deployment should add a shared limiter at the edge or in Redis.
- The Blob wall backend uses read-modify-write on one JSON document. It is fine for small traffic, but concurrent writes can race; use PostgreSQL for a busy public wall.
- There is no admin UI for the expression library; use SQL or extend the seed script.
- Model behavior varies. The runtime validates structure and provenance, but editorial judgment comes from the model, with deterministic repetition and score penalties as guardrails.
- `npm audit` currently reports transitive dev-tooling advisories (`vite`, `cross-spawn`, etc.); they are not production runtime dependencies.
