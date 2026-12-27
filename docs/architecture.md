# Architecture

Sideways uses a lightweight custom agent runtime instead of LangChain, the Vercel AI SDK, or a multi-agent framework. The control we need is narrow and explicit: validate every tool call, enforce a shared budget, handle timeouts, distinguish retrieved from generated text, and make the loop deterministic enough to test.

## Agent loop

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

After a successful run, the top comparison line and the original thought are published to the anonymous wall when a wall backend is configured (see [The wall](wall.md)).

There is **no fixed pipeline**. The model sees the tool descriptions and decides what to do. A typical run is intent → one search → angles → write → evaluate → stop, but it can skip search, skip angles, refine, or ask a clarification when the brief genuinely cannot be interpreted. The prompt explicitly discourages reflexive tool calls and requires evaluation before final selection.

The runtime executes exactly **one tool call per model turn**. If a response contains extra tool calls, only the first runs; the rest receive a `TOOL_CALL_DEFERRED` result and must be re-requested after the model observes the first result. Deferred calls do not consume the tool-call budget.

## Tools

| Tool | Real work it performs |
| --- | --- |
| `analyze_intent` | LLM structured analysis: literal meaning, emotional core, tone guidance, 1–3 retrieval queries, clichés to avoid, clarification decision. |
| `search_expressions` | Hybrid PostgreSQL full-text + pgvector search, reciprocal-rank fusion, tone boost, empty-library and outage handling. Registers the top library references as retrievable candidates. |
| `explore_angles` | LLM generates distinct conceptual domains and specific vehicles; deterministically deduplicates domains. |
| `generate_candidates` | LLM writes candidates from the brief, intent, selected angles, and library inspirations. Enforces provenance, validates referenced IDs, strips formatting, rejects near-duplicates and avoid-list repeats. |
| `evaluate_candidates` | LLM scores relevance, originality, humor, tone fit, naturalness, and overall. Code validates IDs, clamps scores, computes a weighted score, runs deterministic near-duplicate detection, and downgrades/rejects repetitive lines. |
| `refine_candidates` | LLM rewrites weak candidates; code stores lineage and change notes, then requires the refinements to be evaluated. |

Retrieved library lines, substantial reworkings, and original lines are tracked separately as `retrieved`, `adapted`, and `generated`. The API keeps that provenance in the payload; the current homepage hides it so the lines stay the main event. Generated, adapted, and refined candidates must be evaluated before final selection; retrieved library lines may be used without evaluation. The finalizer may only use candidate IDs that exist in the runtime's pool; unknown IDs are discarded and the strongest eligible candidates are used as a fallback.

## Retrieval

`search_expressions` runs:

1. PostgreSQL full-text search (`websearch_to_tsquery`, `ts_rank_cd`, GIN index).
2. pgvector cosine similarity over 1536-dimensional embeddings (HNSW index), filtered to the current embedding model.
3. Reciprocal rank fusion (k=60, semantic weight 1.15, lexical weight 1.0) plus a small tone-tag boost.

Either retriever can fail without taking down the request. If the table is empty, the service skips the embedding call and tells the agent to write from scratch. If PostgreSQL is unavailable, the tool returns a degraded result and generation continues.

## Evaluation and ranking

Each dimension is scored 0–10. The weighted score uses effect-specific weights (humor matters more for laughs/roasts; relevance and originality matter more for "make them think"), blends 78% dimensional average with 22% holistic score, and subtracts a deterministic penalty for near-duplicates. Verdicts are downgraded when repetition crosses a threshold. The shortlist is sorted by this score so the strongest line appears first.

## Limits and stopping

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

## Failure behavior

- Invalid input → `400` with a field-level message.
- Missing server key → `503` with setup guidance.
- Rate limit → `429` with `Retry-After`.
- Provider auth/rate/timeout → typed public error; secrets and stack traces are never returned.
- Empty library / database outage → the agent continues without retrieval and the trace records the degradation.
- Wall publish failure → generation still returns its result; the publish error is logged.
- Finalizer failure → deterministic selection from the candidate pool, marked `partial`.
- No usable candidates → `422 NO_RESULTS`.

## Design decisions and assumptions

- **No auth, billing, marketplace, or multi-agent orchestration.** History and drafts are browser-local; successful runs publish only the top line, original thought, and tone/context/effect/length metadata to the anonymous wall when a wall backend is configured. Prompts, full candidate pools, traces, and user identity are not stored server-side.
- **The homepage is a playground, not a dashboard.** Tone, length, setting, and effect are picked before the run; scores and provenance stay in the payload while the UI shows readable lines. The effect drives evaluation weights and the prompt, and changing tone selects a sensible default effect until the user overrides it.
- **SSE instead of polling** so progress arrives as sanitized trace events and the final result is one payload. The homepage shows the current trace step message during the waiting state and keeps detailed traces out of the main experience.
- **PostgreSQL rather than a vector-only store** because full-text search and vectors live together, and the MVP does not need a separate search service. The wall can use PostgreSQL or fall back to Vercel Blob so the deployed demo works without a managed database.
- **Server-only intelligence.** The browser never receives the OpenRouter key or system prompts. The agent makes no model calls from the client.
- **One bounded repair retry** for structured JSON is included in the provider, in addition to one format fallback for models that reject `json_schema`. This is intentionally bounded so a bad provider response cannot cause an unbounded loop.
- **Fixed embedding dimension** (1536). Supporting multiple dimensions would require a schema migration and re-embedding strategy; that is documented rather than half-implemented.
- **Seed content is authored for this project** and is treated as raw material, not as automatically authoritative. The evaluator can reject it.
