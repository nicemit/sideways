import type { ToolResult } from "@/lib/agent/types";

const SENSITIVE_TOOL_ARGUMENTS = new Set([
  "query",
  "focus",
  "instruction",
  "emphasis",
  "direction",
]);

const ID_ARRAY_ARGUMENTS = new Set(["candidateIds", "angleIds", "useRetrievedIds"]);
const SAFE_SCALAR_ARGUMENTS = new Set(["count", "limit"]);

/**
 * Keep the ledger useful without copying user prose into it. IDs and numeric
 * controls are safe and useful for debugging; free-text instructions are
 * represented only by their length.
 */
export function redactToolArguments(args: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(args)) {
    if (SENSITIVE_TOOL_ARGUMENTS.has(key)) {
      if (typeof value === "string") {
        safe[key] = { redacted: true, length: value.length };
      } else {
        safe[key] = { redacted: true };
      }
      continue;
    }

    if (ID_ARRAY_ARGUMENTS.has(key)) {
      safe[key] = Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string").slice(0, 12)
        : [];
      continue;
    }

    if (SAFE_SCALAR_ARGUMENTS.has(key) && (typeof value === "number" || typeof value === "boolean")) {
      safe[key] = value;
      continue;
    }

    if (value === null) {
      safe[key] = null;
    } else {
      safe[key] = { redacted: true, type: typeof value };
    }
  }

  return safe;
}

/**
 * Avoid using raw tool summaries here: several tools quote model-generated
 * queries or candidate text in their summaries. This produces a compact,
 * content-free summary from counts and error codes instead.
 */
export function summarizeToolResult(toolName: string, result: ToolResult): string {
  if (!result.ok) {
    return `${toolName} failed (${result.error?.code ?? "TOOL_FAILED"})`;
  }

  const meta = result.meta ?? {};
  switch (toolName) {
    case "analyze_intent":
      return `Brief analyzed; ${numberMeta(meta.searchQueries)} search queries proposed.`;
    case "search_expressions":
      return `Library search: ${numberMeta(meta.results)} results; ${numberMeta(meta.candidates)} candidates added.`;
    case "explore_angles":
      return `Explored ${numberMeta(meta.angles)} angles.`;
    case "generate_candidates":
      return `Generated ${numberMeta(meta.accepted)}; rejected ${numberMeta(meta.rejected)}.`;
    case "evaluate_candidates":
      return `Evaluated ${numberMeta(meta.evaluated)}; keep ${numberMeta(meta.keep)}, refine ${numberMeta(meta.refine)}, reject ${numberMeta(meta.reject)}.`;
    case "refine_candidates":
      return `Refined ${numberMeta(meta.accepted)}; rejected ${numberMeta(meta.rejected)}.`;
    default:
      return `${toolName} completed.`;
  }
}

function numberMeta(value: string | number | boolean | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Store only rejection reasons and counts, never rejected candidate text. */
export function rejectionCounts(result: ToolResult): Record<string, number> | undefined {
  if (!result.data || typeof result.data !== "object") return undefined;
  const rejected = (result.data as { rejected?: unknown }).rejected;
  if (!Array.isArray(rejected)) return undefined;

  const counts: Record<string, number> = {};
  for (const item of rejected) {
    if (!item || typeof item !== "object") continue;
    const reason = (item as { reason?: unknown }).reason;
    if (typeof reason !== "string" || !reason) continue;
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return Object.keys(counts).length > 0 ? counts : undefined;
}
