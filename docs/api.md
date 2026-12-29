# API

All endpoints run on the Node.js runtime and return `Cache-Control: no-store`.

## `POST /api/generate`

Request body:

```json
{
  "idea": "Describe someone who works extremely hard but never gets promoted.",
  "tone": "sarcastic",
  "context": "everyday",
  "effect": "laugh",
  "length": "short",
  "avoid": [],
  "variation": "optional-client-token"
}
```

| Field | Rules |
| --- | --- |
| `idea` | 8–600 characters. |
| `tone` | Optional; defaults to `sarcastic`. One of `funny`, `dark`, `clever`, `poetic`, `sarcastic`, `savage`, `absurd`, `intelligent`, or `warm`. |
| `context` | Optional; defaults to `everyday`. One of `workplace`, `dating`, `social`, `family`, `creative`, `storytelling`, `everyday`, or `professional`. |
| `effect` | Optional; defaults to `laugh`. One of `laugh`, `think`, `roast`, `picture`, `impress`, or `persuade`. |
| `length` | Optional; defaults to `short`. One of `very-short`, `short`, `balanced`, `long`, or `very-long`. |
| `avoid` | Optional list of up to 20 earlier lines to avoid on regeneration. |
| `variation` | Optional client token to vary regenerations. |

The response is `text/event-stream` with:

- `event: trace` — sanitized progress events (tool names, summaries, counts, durations). The homepage uses the current step message in its waiting state and ignores the rest.
- `event: result` — the final JSON object with `status`, `summary`, `comparisons`, `meta`, `trace`, and a compact `ledger` of turns, redacted tool arguments, outcomes, recoveries, stop reason, and finalization mode.
- `event: error` — `{ "error": { "code": "...", "message": "..." } }`.

Plain JSON errors are returned before streaming starts (validation, configuration, rate limit). The route is rate-limited per client IP to 5 requests per minute and 15 requests per rolling 24 hours by default (`RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_DAILY_MAX`), returning `429` with `Retry-After` and `X-RateLimit-*` headers. Counts are in memory per instance. The route sets `maxDuration = 150` on Vercel.

`GET /api/generate` is a small readiness probe:

```json
{ "ok": true, "endpoint": "/api/generate", "method": "POST" }
```

## `GET /api/health`

Returns overall status, database reachability, and OpenRouter configuration state:

```json
{
  "status": "ok",
  "checks": {
    "database": { "ok": true, "latencyMs": 4 },
    "openrouter": { "configured": true, "model": "deepseek/deepseek-v4.1-flash" }
  },
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

`status` is `ok` only when OpenRouter is configured and the database is reachable; otherwise it is `degraded`. No API key, connection string, or internal error detail is exposed.

## `GET /api/lines`

Lists wall lines.

| Query | Values | Default |
| --- | --- | --- |
| `sort` | `top` (most liked) or `new` (newest first) | `top` |
| `limit` | 1–50 | `24` |
| `offset` | 0–10000 | `0` |

Response:

```json
{
  "lines": [],
  "total": 0,
  "sort": "top",
  "limit": 24,
  "offset": 0,
  "available": true
}
```

When no wall backend is configured or the store fails, it returns an empty list with `available: false`.

## `POST /api/lines/[id]/like`

Increments a line's like counter and returns:

```json
{ "id": "uuid", "likeCount": 3 }
```

- Rate-limited to 120 likes per minute per client.
- `429` with `Retry-After` when rate-limited.
- `404` when the line ID is unknown.
- `503` when the wall is unavailable.
- Repeat likes in the same browser are prevented client-side with `localStorage` (`sideways.likes.v1`).
