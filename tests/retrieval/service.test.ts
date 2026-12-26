import { describe, expect, it } from "vitest";
import { RetrievalService } from "@/lib/retrieval/service";
import { FakeExpressionRepository, sampleExpression, silentLogger } from "@/tests/helpers/fakes";

function service(options: {
  repository: FakeExpressionRepository;
  embed?: (query: string) => Promise<number[]>;
}) {
  return new RetrievalService({
    repository: options.repository,
    embedQuery: options.embed ?? (async () => [1, 0, 0]),
    embeddingModel: "test/embedding-model",
    log: silentLogger,
  });
}

describe("hybrid retrieval", () => {
  it("returns empty immediately for an empty library without paying for an embedding", async () => {
    const repository = new FakeExpressionRepository();
    repository.countValue = 0;
    let embedded = 0;
    const retrieval = service({
      repository,
      embed: async () => {
        embedded += 1;
        return [1, 0, 0];
      },
    });

    const result = await retrieval.search({ query: "office invisibility" });

    expect(result.expressions).toHaveLength(0);
    expect(result.diagnostics.degradedReason).toBe("library_empty");
    expect(embedded).toBe(0);
    expect(repository.lexicalCalls).toHaveLength(0);
  });

  it("fuses lexical and semantic ranks with reciprocal rank fusion", async () => {
    const repository = new FakeExpressionRepository();
    const a = sampleExpression({ id: "a", text: "A lighthouse with no sea." });
    const b = sampleExpression({ id: "b", text: "A treadmill desk with a corner office." });
    const c = sampleExpression({ id: "c", text: "A fax machine in a cloud office." });
    repository.lexical = [
      { expression: a, rank: 0.9 },
      { expression: b, rank: 0.5 },
    ];
    repository.semantic = [
      { expression: b, similarity: 0.9 },
      { expression: c, similarity: 0.8 },
    ];

    const result = await service({ repository }).search({ query: "office machinery" });

    expect(result.expressions.map((expression) => expression.id)).toEqual(["b", "c", "a"]);
    expect(result.expressions[0]!.matchType).toBe("both");
    expect(result.expressions[1]!.matchType).toBe("semantic");
    expect(result.expressions[2]!.matchType).toBe("lexical");
    expect(result.expressions[0]!.retrievalScore).toBe(1);
    expect(result.diagnostics.semanticMatches).toBe(2);
    expect(result.diagnostics.lexicalMatches).toBe(2);
    expect(repository.semanticCalls[0]!.model).toBe("test/embedding-model");
  });

  it("degrades to lexical search when embeddings fail", async () => {
    const repository = new FakeExpressionRepository();
    const a = sampleExpression({ id: "a" });
    repository.lexical = [{ expression: a, rank: 1 }];

    const result = await service({
      repository,
      embed: async () => {
        throw new Error("embedding provider down");
      },
    }).search({ query: "lighthouse" });

    expect(result.expressions).toHaveLength(1);
    expect(result.diagnostics.embeddingUsed).toBe(false);
    expect(result.diagnostics.degradedReason).toBe("semantic_unavailable");
  });

  it("returns lexical results when the semantic query fails", async () => {
    const repository = new FakeExpressionRepository();
    const a = sampleExpression({ id: "a" });
    repository.lexical = [{ expression: a, rank: 1 }];
    repository.failSemantic = new Error("vector index unavailable");

    const result = await service({ repository }).search({ query: "lighthouse" });

    expect(result.expressions).toHaveLength(1);
    expect(result.diagnostics.embeddingUsed).toBe(false);
    expect(result.diagnostics.semanticMatches).toBe(0);
    expect(result.diagnostics.degradedReason).toBe("semantic_unavailable");
  });

  it("boosts expressions tagged with the requested tone", async () => {
    const repository = new FakeExpressionRepository();
    const toneMatched = sampleExpression({ id: "a", toneTags: ["dark"] });
    const neutral = sampleExpression({ id: "b", toneTags: ["warm"] });
    repository.lexical = [
      { expression: neutral, rank: 0.8 },
      { expression: toneMatched, rank: 0.7 },
    ];

    const result = await service({ repository }).search({ query: "work", tone: "dark" });

    // The lexical gap is small enough for the 6% tone boost to reorder the pair.
    expect(result.expressions[0]!.id).toBe("a");
  });
});
