"use client";

import { useEffect, useState } from "react";
import { hasLikedLine, rememberLikedLine } from "@/lib/wall/client";
import type { WallLikeResponse } from "@/lib/wall/types";

function KatanaIcon() {
  return (
    <svg
      className="katana-icon"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d="M8.7 15.3C11.1 12.9 17.6 5.8 21.2 2.2c.6-.6 1.4.2.8.8-3.6 3.7-10.3 10.4-12.7 12.8Z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M7.1 13.7l3.3 3.4" />
      <path d="M8.3 16.7l-4 4.1" strokeWidth="2.1" />
      <circle cx="3.6" cy="21.4" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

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
      <KatanaIcon />
      <span>{count}</span>
    </button>
  );
}
