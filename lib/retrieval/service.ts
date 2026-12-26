import { logger } from "@/lib/logger";
import type {
  ExpressionRepository,
  RetrievalResult,
  RetrievedExpression,
  SemanticHit,
  LexicalHit,
} from "@/lib/retrieval/types";

export type EmbedQuery = (query: string, signal?: AbortSignal) => Promise<number[]>;

export interface RetrievalServiceOptions {
  repository: ExpressionRepository;
  embedQuery: EmbedQuery;
  embeddingModel: string;
  log?: typeof logger;
}

const RRF_K = 60;
const LEXICAL_WEIGHT = 1;
const SEMANTIC_WEIGHT = 1.15;

type Fused = {
  expression: RetrievedExpression;
  score: number;
  lexicalRank: number | null;
  semanticRank: number | null;
  lexicalRankValue: number;
  semanticSimilarity: number | null;
};

/**
 * Hybrid retrieval: PostgreSQL full-text ranking and pgvector cosine ranking
 * are fused with reciprocal rank fusion. Either retriever can fail without
 * taking down the whole request.
 */
export class RetrievalService {
  private readonly repository: ExpressionRepository;
  private readonly embedQuery: EmbedQuery;
  private readonly embeddingModel: string;
  private readonly log: typeof logger;

  constructor(options: RetrievalServiceOptions) {
    this.repository = options.repository;
    this.embedQuery = options.embedQuery;
    this.embeddingModel = options.embeddingModel;
    this.log = options.log ?? logger;
  }

  async search(input: {
    query: string;
    limit?: number;
    tone?: string;
    signal?: AbortSignal;
  }): Promise<RetrievalResult> {
    const query = input.query.trim();
    const limit = Math.max(1, Math.min(input.limit ?? 6, 12));
    const fetchLimit = Math.min(30, Math.max(limit * 4, 12));
    const totalInLibrary = await this.repository.count();

    if (totalInLibrary === 0) {
      return {
        expressions: [],
        diagnostics: {
          totalInLibrary: 0,
          lexicalMatches: 0,
          semanticMatches: 0,
          embeddingUsed: false,
          degradedReason: "library_empty",
        },
      };
    }

    const lexicalPromise = this.repository.searchLexical(query, fetchLimit);
    const semanticPromise = this.searchSemanticSafe(query, fetchLimit, input.signal);

    const [lexicalResult, semanticResult] = await Promise.allSettled([lexicalPromise, semanticPromise]);
    let lexical: LexicalHit[] = [];
    let semantic: SemanticHit[] = [];
    let embeddingUsed = false;
    let degradedReason: string | undefined;

    if (lexicalResult.status === "fulfilled") {
      lexical = lexicalResult.value;
    } else {
      degradedReason = "lexical_search_failed";
      this.log.warn("Lexical expression search failed", {
        error: lexicalResult.reason instanceof Error ? lexicalResult.reason.message : String(lexicalResult.reason),
      });
    }

    if (semanticResult.status === "fulfilled") {
      semantic = semanticResult.value.hits;
      embeddingUsed = semanticResult.value.embeddingUsed;
      if (semanticResult.value.degradedReason) degradedReason = semanticResult.value.degradedReason;
    } else {
      degradedReason = "semantic_search_failed";
      this.log.warn("Semantic expression search failed", {
        error: semanticResult.reason instanceof Error ? semanticResult.reason.message : String(semanticResult.reason),
      });
    }

    if (lexical.length === 0 && semantic.length === 0) {
      return {
        expressions: [],
        diagnostics: {
          totalInLibrary,
          lexicalMatches: 0,
          semanticMatches: 0,
          embeddingUsed,
          degradedReason,
        },
      };
    }

    const fused = new Map<string, Fused>();
    lexical.forEach((hit, index) => {
      fused.set(hit.expression.id, {
        expression: {
          ...hit.expression,
          retrievalScore: 0,
          matchType: "lexical",
          lexicalRank: index + 1,
          semanticRank: null,
          similarity: null,
        },
        score: LEXICAL_WEIGHT / (RRF_K + index + 1),
        lexicalRank: index + 1,
        semanticRank: null,
        lexicalRankValue: hit.rank,
        semanticSimilarity: null,
      });
    });
    semantic.forEach((hit, index) => {
      const existing = fused.get(hit.expression.id);
      if (existing) {
        existing.score += SEMANTIC_WEIGHT / (RRF_K + index + 1);
        existing.semanticRank = index + 1;
        existing.semanticSimilarity = hit.similarity;
        existing.expression.matchType = "both";
        existing.expression.semanticRank = index + 1;
        existing.expression.similarity = hit.similarity;
      } else {
        fused.set(hit.expression.id, {
          expression: {
            ...hit.expression,
            retrievalScore: 0,
            matchType: "semantic",
            lexicalRank: null,
            semanticRank: index + 1,
            similarity: hit.similarity,
          },
          score: SEMANTIC_WEIGHT / (RRF_K + index + 1),
          lexicalRank: null,
          semanticRank: index + 1,
          lexicalRankValue: 0,
          semanticSimilarity: hit.similarity,
        });
      }
    });

    const results = [...fused.values()]
      .map((entry) => {
        let score = entry.score;
        if (input.tone && entry.expression.toneTags.includes(input.tone)) score *= 1.06;
        return { ...entry, score };
      })
      .sort((a, b) => b.score - a.score || b.lexicalRankValue - a.lexicalRankValue)
      .slice(0, limit);

    const maxScore = results[0]?.score ?? 1;
    return {
      expressions: results.map((entry) => ({
        ...entry.expression,
        retrievalScore: Number((entry.score / maxScore).toFixed(4)),
      })),
      diagnostics: {
        totalInLibrary,
        lexicalMatches: lexical.length,
        semanticMatches: semantic.length,
        embeddingUsed,
        degradedReason,
      },
    };
  }

  private async searchSemanticSafe(
    query: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ hits: SemanticHit[]; embeddingUsed: boolean; degradedReason?: string }> {
    try {
      if (signal?.aborted) throw new Error("Aborted");
      const embedding = await this.embedQuery(query, signal);
      const hits = await this.repository.searchSemantic(embedding, limit, this.embeddingModel);
      return { hits, embeddingUsed: true };
    } catch (error) {
      this.log.warn("Semantic retrieval degraded to lexical search", {
        error: error instanceof Error ? error.message : String(error),
      });
      return { hits: [], embeddingUsed: false, degradedReason: "semantic_unavailable" };
    }
  }
}
