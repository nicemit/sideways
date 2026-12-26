"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { hasLikedLine, rememberLikedLine } from "@/lib/wall/client";
import type { WallLikeResponse } from "@/lib/wall/types";

export function LikeButton({
  id,
  initialCount,
}: {
  id: string;
  initialCount: number;
}) {
  const [count, setCount] = useState(initialCount);
  const [liked, setLiked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLiked(hasLikedLine(id));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [id]);

  async function like() {
    if (liked || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/lines/${encodeURIComponent(id)}/like`, {
        method: "POST",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("like failed");
      const data = (await response.json()) as WallLikeResponse;
      setCount(typeof data.likeCount === "number" ? data.likeCount : count + 1);
      rememberLikedLine(id);
      setLiked(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const label = liked
    ? `Liked, ${count} ${count === 1 ? "like" : "likes"}`
    : `Like this line, ${count} ${count === 1 ? "like" : "likes"}`;

  return (
    <button
      type="button"
      className={`like-button${liked ? " is-liked" : ""}${failed ? " is-failed" : ""}`}
      onClick={() => void like()}
      disabled={busy}
      aria-pressed={liked}
      aria-label={failed ? "Could not like that. Try again." : label}
      title={failed ? "Could not like that. Try again." : label}
    >
      <Heart size={15} aria-hidden="true" fill={liked ? "currentColor" : "none"} />
      <span>{count}</span>
    </button>
  );
}
