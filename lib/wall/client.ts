const VISITED_KEY = "sideways.visited.v1";
const LIKES_KEY = "sideways.likes.v1";

export function hasVisitedBefore(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(VISITED_KEY) !== null;
  } catch {
    return false;
  }
}

export function markVisited(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage.getItem(VISITED_KEY) === null) {
      window.localStorage.setItem(VISITED_KEY, String(Date.now()));
    }
  } catch {
    // Storage may be unavailable in private or restricted contexts.
  }
}

export function likedLineIds(): string[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(LIKES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((value): value is string => typeof value === "string").slice(-500);
  } catch {
    return [];
  }
}

export function hasLikedLine(id: string): boolean {
  return likedLineIds().includes(id);
}

export function rememberLikedLine(id: string): void {
  try {
    if (typeof window === "undefined") return;
    const current = likedLineIds();
    if (current.includes(id)) return;
    current.push(id);
    window.localStorage.setItem(LIKES_KEY, JSON.stringify(current.slice(-500)));
  } catch {
    // Storage may be unavailable.
  }
}
