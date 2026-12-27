import type { WallLine } from "@/lib/wall/types";

/**
 * Keeps one wall line for each original thought. If several lines share a
 * thought, the line with the most likes stays. Ties keep the first line.
 */
export function dedupeWallLinesByThought(lines: WallLine[]): WallLine[] {
  const indexByThought = new Map<string, number>();
  const out: WallLine[] = [];
  for (const line of lines) {
    const key = line.thought.trim();
    const existing = indexByThought.get(key);
    if (existing === undefined) {
      indexByThought.set(key, out.length);
      out.push(line);
    } else if (line.likeCount > out[existing]!.likeCount) {
      out[existing] = line;
    }
  }
  return out;
}
