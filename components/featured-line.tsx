"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LikeButton } from "@/components/like-button";
import { featuredHidden, hasVisitedBefore, markVisited, setFeaturedHidden } from "@/lib/wall/client";
import type { WallLine, WallListResponse } from "@/lib/wall/types";

/**
 * Shown below the hero for returning visitors (localStorage marker set on a
 * previous visit). Picks a line from the public wall so a returning visitor can
 * like it and follow through to the full wall page.
 */
export function FeaturedLine() {
  const [line, setLine] = useState<WallLine | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!hasVisitedBefore()) {
      markVisited();
      return;
    }
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      if (featuredHidden()) {
        setHidden(true);
        return;
      }
      fetch("/api/lines?sort=top&limit=12", { cache: "no-store", signal: controller.signal })
        .then((response) => (response.ok ? (response.json() as Promise<WallListResponse>) : null))
        .then((data) => {
          if (!active || !data || !data.available || data.lines.length === 0) return;
          const pick = data.lines[Math.floor(Math.random() * data.lines.length)];
          setLine(pick ?? null);
        })
        .catch(() => {
          // Teaser is optional; stay quiet if the wall is unavailable.
        });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  if (!line || hidden) return null;

  function hide() {
    setFeaturedHidden(true);
    setHidden(true);
  }

  return (
    <aside className="featured-wall home-column" aria-label="A line from the wall">
      <div className="featured-wall-head">
        <span className="featured-wall-label">from the wall</span>
        <div className="featured-wall-head-actions">
          <button type="button" className="featured-wall-hide" onClick={hide}>
            hide
          </button>
          <Link className="featured-wall-more" href="/wall">
            see all lines ↗
          </Link>
        </div>
      </div>
      <div className="featured-wall-body">
        <Link className="featured-wall-link" href="/wall">
          <blockquote className="featured-wall-quote">
            <p>{line.text}</p>
          </blockquote>
          <p className="featured-wall-thought">on “{line.thought}”</p>
        </Link>
        <LikeButton id={line.id} initialCount={line.likeCount} />
      </div>
      <div className="featured-wall-foot">
        <Link className="featured-wall-cta" href="/wall">
          Browse the wall <span aria-hidden="true">→</span>
        </Link>
      </div>
    </aside>
  );
}
