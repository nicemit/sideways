export const WALL_PAGE_SIZE = 10;

export type WallSort = "top" | "new";

export interface PublishInput {
  thought: string;
  tone: string;
  context: string;
  effect: string;
  length: string;
  comparisons: Array<{
    text: string;
    kind: string;
    source: string;
    explanation: string;
  }>;
}

export interface WallLine {
  id: string;
  text: string;
  thought: string;
  kind: string;
  source: string;
  explanation: string;
  tone: string;
  context: string;
  effect: string;
  length: string;
  likeCount: number;
  createdAt: string;
}

export interface WallListResponse {
  lines: WallLine[];
  total: number;
  sort: WallSort;
  limit: number;
  offset: number;
  available: boolean;
}

export interface WallLikeResponse {
  id: string;
  likeCount: number;
}
