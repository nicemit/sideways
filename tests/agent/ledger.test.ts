import { describe, expect, it } from "vitest";
import { redactToolArguments, rejectionCounts, summarizeToolResult } from "@/lib/agent/ledger";
import type { ToolResult } from "@/lib/agent/types";

describe("run ledger helpers", () => {
  it("redacts free-text tool arguments while retaining IDs and numeric controls", () => {
    const args = {
      query: "a private office situation",
      focus: "the user's confidential story",
      instruction: "make it sharper",
      emphasis: "sensitive context",
      direction: "use an unexpected domain",
      limit: 6,
      count: 3,
      candidateIds: ["cand_1", "cand_2"],
      angleIds: ["angle_1"],
      useRetrievedIds: ["expr_1"],
      unknown: { nested: true },
    };

    const redacted = redactToolArguments(args);
    const serialized = JSON.stringify(redacted);

    expect(redacted.query).toEqual({ redacted: true, length: args.query.length });
    expect(redacted.focus).toEqual({ redacted: true, length: args.focus.length });
    expect(redacted.instruction).toEqual({ redacted: true, length: args.instruction.length });
    expect(redacted.limit).toBe(6);
    expect(redacted.count).toBe(3);
    expect(redacted.candidateIds).toEqual(["cand_1", "cand_2"]);
    expect(redacted.useRetrievedIds).toEqual(["expr_1"]);
    expect(redacted.unknown).toEqual({ redacted: true, type: "object" });
    expect(serialized).not.toContain("private office");
    expect(serialized).not.toContain("confidential story");
    expect(serialized).not.toContain("make it sharper");
    expect(serialized).not.toContain("sensitive context");
    expect(serialized).not.toContain("unexpected domain");
  });

  it("summarizes tools from counts without copying quoted queries or candidate text", () => {
    const searchResult: ToolResult = {
      ok: true,
      summary: 'Found 3 references for "a private office situation".',
      meta: { results: 3, candidates: 2, libraryTotal: 95 },
    };
    const generateResult: ToolResult = {
      ok: true,
      summary: 'Wrote 2 candidates including "secret line".',
      meta: { accepted: 2, rejected: 1 },
    };
    const evaluationResult: ToolResult = {
      ok: true,
      summary: "Evaluated candidates.",
      meta: { evaluated: 4, keep: 2, refine: 1, reject: 1 },
    };

    expect(summarizeToolResult("search_expressions", searchResult)).toBe(
      "Library search: 3 results; 2 candidates added.",
    );
    expect(summarizeToolResult("generate_candidates", generateResult)).toBe("Generated 2; rejected 1.");
    expect(summarizeToolResult("evaluate_candidates", evaluationResult)).toBe(
      "Evaluated 4; keep 2, refine 1, reject 1.",
    );
    expect(JSON.stringify(
      [searchResult, generateResult, evaluationResult].map((result) => summarizeToolResult("search_expressions", result)),
    )).not.toContain("secret line");
  });

  it("records rejection reasons and counts without retaining rejected text", () => {
    const result: ToolResult = {
      ok: false,
      summary: "No candidates survived.",
      data: {
        rejected: [
          { text: "a rejected private line", reason: "leaked_commentary" },
          { text: "another rejected line", reason: "duplicate" },
          { text: "a third rejected line", reason: "leaked_commentary" },
        ],
      },
      error: { code: "NO_NEW_CANDIDATES", message: "Try again." },
    };

    const counts = rejectionCounts(result);
    expect(counts).toEqual({ leaked_commentary: 2, duplicate: 1 });
    expect(JSON.stringify(counts)).not.toContain("rejected private");
  });
});
