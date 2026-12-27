# Configuration

The app and its scripts load `.env.local` (then `.env`) automatically. Copy [`.env.example`](../.env.example) to `.env.local` and fill in the values you need. Never commit `.env.local`; it is gitignored.

## Environment variables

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
| `RATE_LIMIT_MAX_REQUESTS` | `5` | Per-instance `/api/generate` requests per short window. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Short rate-limit window. |
| `RATE_LIMIT_DAILY_MAX` | `15` | Per-instance `/api/generate` requests per client IP in a rolling 24-hour window. |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`, or `silent`. |

### Rate limits

`/api/generate` allows **5 requests per minute** and **15 requests per rolling 24 hours** per client IP by default. Counts are kept in memory per serverless instance, so they reset on cold starts and are not shared across instances. For stronger protection, add a Vercel Firewall rate-limit rule or a shared Redis/PostgreSQL limiter in front.

## Run without PostgreSQL

You can skip Docker and the database for a quick local UI or agent test:

```bash
cp .env.example .env.local
# Set OPENROUTER_API_KEY.
# Remove or leave DATABASE_URL empty.
# Optionally set BLOB_READ_WRITE_TOKEN to test the wall with a Vercel Blob store.
npm run dev
```

Without a database, the agent still writes comparisons from the brief alone (library search degrades gracefully), and history and drafts stay in the browser. The wall shows its unavailable state unless `BLOB_READ_WRITE_TOKEN` is set.

Leave `DATABASE_URL` empty in that case: the wall selects PostgreSQL whenever `DATABASE_URL` is non-empty, even if the database is unreachable.

## Switching OpenRouter models

The model is loaded from `OPENROUTER_MODEL` and has no hardcoded fallback in `lib/config.ts`. Current production model: `deepseek/deepseek-v4.1-flash`.

Change only configuration:

```env
OPENROUTER_MODEL=anthropic/claude-sonnet-4.6
```

No application code changes are required. The provider uses OpenRouter's OpenAI-compatible chat, tool-call, structured-output, and embedding APIs and requests providers that support the parameters in use.

Notes:

- The model must support tool calling and structured JSON. Providers that do not support the requested parameters are excluded by OpenRouter routing.
- Embedding models and dimensions are separate. If you change `OPENROUTER_EMBEDDING_DIMENSIONS`, add a migration to change the `vector(1536)` column, then re-embed the library. If you change only the embedding model with the same dimensions, run `npm run db:seed -- --reembed`.
- Reasoning effort applies to the outer agent. Structured calls deliberately use `none` because hidden reasoning tokens can consume the completion budget and cause truncated or empty JSON.
