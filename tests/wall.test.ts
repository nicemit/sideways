import { afterEach, describe, expect, it, vi } from "vitest";
import {
  featuredHidden,
  hasLikedLine,
  hasVisitedBefore,
  likedLineIds,
  markVisited,
  rememberLikedLine,
  setFeaturedHidden,
  setSuggestionsHidden,
  suggestionsHidden,
} from "@/lib/wall/client";
import { memoryStorage } from "@/tests/helpers/history";
import { dedupeWallLinesByThought } from "@/lib/wall/dedupe";
import type { WallLine } from "@/lib/wall/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("wall client storage", () => {
  it("marks a first visit and reports returning visitors afterwards", () => {
    const { data, storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    expect(hasVisitedBefore()).toBe(false);
    markVisited();
    expect(hasVisitedBefore()).toBe(true);
    expect(data.has("sideways.visited.v1")).toBe(true);

    const first = data.get("sideways.visited.v1");
    markVisited();
    expect(data.get("sideways.visited.v1")).toBe(first);
  });

  it("remembers liked lines without duplicating them", () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    expect(hasLikedLine("line-1")).toBe(false);
    rememberLikedLine("line-1");
    rememberLikedLine("line-1");
    rememberLikedLine("line-2");
    expect(likedLineIds()).toEqual(["line-1", "line-2"]);
    expect(hasLikedLine("line-1")).toBe(true);
    expect(hasLikedLine("line-3")).toBe(false);
  });

  it("stores homepage display preferences", () => {
    const { storage } = memoryStorage();
    vi.stubGlobal("window", { localStorage: storage });

    expect(suggestionsHidden()).toBe(false);
    expect(featuredHidden()).toBe(false);
    setSuggestionsHidden(true);
    setFeaturedHidden(true);
    expect(suggestionsHidden()).toBe(true);
    expect(featuredHidden()).toBe(true);
    setSuggestionsHidden(false);
    setFeaturedHidden(false);
    expect(suggestionsHidden()).toBe(false);
    expect(featuredHidden()).toBe(false);
  });

  it("keeps one wall line for each thought, keeping the most liked line", () => {
    const base: WallLine = {
      id: "a",
      text: "First line",
      thought: "Meetings about meetings",
      kind: "metaphor",
      source: "generated",
      explanation: "",
      tone: "funny",
      context: "workplace",
      effect: "laugh",
      length: "balanced",
      likeCount: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const lines: WallLine[] = [
      base,
      { ...base, id: "b", text: "Second line", thought: "Meetings about meetings", likeCount: 3 },
      { ...base, id: "c", text: "Other line", thought: "A different thought", likeCount: 0 },
      { ...base, id: "d", text: "Third line", thought: "Meetings about meetings", likeCount: 2 },
    ];
    const deduped = dedupeWallLinesByThought(lines);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]!.id).toBe("b");
    expect(deduped[1]!.id).toBe("c");
  });

  it("fails closed when storage is unavailable or corrupted", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("storage unavailable");
        },
        setItem: () => {
          throw new Error("storage unavailable");
        },
      },
    });
    expect(hasVisitedBefore()).toBe(false);
    expect(likedLineIds()).toEqual([]);
    expect(hasLikedLine("line-1")).toBe(false);
    expect(() => markVisited()).not.toThrow();
    expect(() => rememberLikedLine("line-1")).not.toThrow();

    const { storage } = memoryStorage();
    storage.setItem("sideways.likes.v1", "{bad json");
    vi.stubGlobal("window", { localStorage: storage });
    expect(likedLineIds()).toEqual([]);
  });
});
