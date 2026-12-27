const VISITED_KEY = "sideways.visited.v1";
const LIKES_KEY = "sideways.likes.v1";
const SUGGESTIONS_HIDDEN_KEY = "sideways.suggestions.hidden.v1";
const FEATURED_HIDDEN_KEY = "sideways.featured.hidden.v1";

function readFlag(key: string): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, enabled: boolean): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, enabled ? "1" : "0");
    }
  } catch {
    // Storage may be unavailable in private or restricted contexts.
  }
}

export function suggestionsHidden(): boolean {
  return readFlag(SUGGESTIONS_HIDDEN_KEY);
}

export function setSuggestionsHidden(hidden: boolean): void {
  writeFlag(SUGGESTIONS_HIDDEN_KEY, hidden);
}

export function featuredHidden(): boolean {
  return readFlag(FEATURED_HIDDEN_KEY);
}

export function setFeaturedHidden(hidden: boolean): void {
  writeFlag(FEATURED_HIDDEN_KEY, hidden);
}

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
