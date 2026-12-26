import type { ComparisonKind } from "@/lib/domain/options";

export interface ExpressionRecord {
  id: string;
  text: string;
  kind: ComparisonKind;
  meaning: string;
  origin: string;
  attribution: string | null;
  toneTags: string[];
  contextTags: string[];
  themes: string[];
  usageNote: string | null;
  usageCount: number;
}

export interface LexicalHit {
  expression: ExpressionRecord;
  rank: number;
}

export interface SemanticHit {
  expression: ExpressionRecord;
  similarity: number;
}

export interface RetrievedExpression extends ExpressionRecord {
  retrievalScore: number;
  matchType: "lexical" | "semantic" | "both";
  lexicalRank: number | null;
  semanticRank: number | null;
  similarity: number | null;
}

export interface RetrievalDiagnostics {
  totalInLibrary: number;
  lexicalMatches: number;
  semanticMatches: number;
  embeddingUsed: boolean;
  degradedReason?: string;
}

export interface RetrievalResult {
  expressions: RetrievedExpression[];
  diagnostics: RetrievalDiagnostics;
}

export interface ExpressionRepository {
  count(): Promise<number>;
  searchLexical(query: string, limit: number): Promise<LexicalHit[]>;
  searchSemantic(embedding: number[], limit: number, embeddingModel: string): Promise<SemanticHit[]>;
}
