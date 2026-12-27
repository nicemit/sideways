"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LikeButton } from "@/components/like-button";
import { LENGTH_BY_ID, TONE_BY_ID } from "@/lib/domain/options";
import { relativeTime } from "@/lib/history";
import type { WallLine, WallListResponse, WallSort } from "@/lib/wall/types";

const PAGE_SIZE = 24;
const SOURCE_LABEL: Record<string, string> = {
  generated: "fresh ink",
  retrieved: "from the vault",
  adapted: "vault remix",
};

export function Wall() {
  const [sort, setSort] = useState<WallSort>("top");
  const [lines, setLines] = useState<WallLine[]>([]);
  const [total, setTotal] = useState(0);
  const [available, setAvailable] = useState(true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch(`/api/lines?sort=${sort}&limit=${PAGE_SIZE}&offset=0`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("wall request failed");
        return (await response.json()) as WallListResponse;
      })
      .then((data) => {
        if (!active) return;
        setLines(data.lines);
        setTotal(data.total);
        setAvailable(data.available);
        setStatus("ready");
      })
      .catch((error) => {
        if (!active || (error instanceof Error && error.name === "AbortError")) return;
        setStatus("error");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [sort]);

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/lines?sort=${sort}&limit=${PAGE_SIZE}&offset=${lines.length}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("wall request failed");
      const data = (await response.json()) as WallListResponse;
      setLines((current) => {
        const seen = new Set(current.map((line) => line.id));
        return [...current, ...data.lines.filter((line) => !seen.has(line.id))];
      });
      setTotal(data.total);
      setAvailable(data.available);
    } catch {
      // Keep the already loaded lines; the button can be pressed again.
    } finally {
      setLoadingMore(false);
    }
  }

  function toneLabel(tone: string): string {
    const entry = (TONE_BY_ID as Record<string, { label: string } | undefined>)[tone];
    return entry?.label ?? tone;
  }

  function lengthLabel(length: string): string {
    const entry = (LENGTH_BY_ID as Record<string, { label: string } | undefined>)[length];
    return entry?.label ?? length;
  }

  return (
    <section className="wall home-column" aria-busy={status === "loading"} aria-label="The wall">
      <div className="wall-toolbar">
        <div className="wall-tabs" role="group" aria-label="Sort lines">
          <button
            type="button"
            className={`wall-tab${sort === "top" ? " is-active" : ""}`}
            aria-pressed={sort === "top"}
            onClick={() => {
              if (sort !== "top") setStatus("loading");
              setSort("top");
            }}
          >
            Most liked
          </button>
          <button
            type="button"
            className={`wall-tab${sort === "new" ? " is-active" : ""}`}
            aria-pressed={sort === "new"}
            onClick={() => {
              if (sort !== "new") setStatus("loading");
              setSort("new");
            }}
          >
            Newest
          </button>
        </div>
        <span className="wall-count">
          {status === "ready" && available
            ? `${total} ${total === 1 ? "line" : "lines"}`
            : ""}
        </span>
      </div>

      {status === "loading" ? <p className="wall-status">Loading the wall…</p> : null}

      {status === "error" ? (
        <div className="wall-empty">
          <p>The wall took a wrong turn.</p>
          <p className="wall-empty-note">Refresh the page to try again.</p>
        </div>
      ) : null}

      {status === "ready" && !available ? (
        <div className="wall-empty">
          <p>The wall is not connected yet.</p>
          <p className="wall-empty-note">
            Generated lines will appear here once the database is connected.
          </p>
        </div>
      ) : null}

      {status === "ready" && available && lines.length === 0 ? (
        <div className="wall-empty">
          <p>Nothing on the wall yet.</p>
          <p className="wall-empty-note">
            <Link href="/">Say something sideways</Link> and yours could be the first line.
          </p>
        </div>
      ) : null}

      {status === "ready" && lines.length > 0 ? (
        <>
          <ul className="wall-list">
            {lines.map((line) => (
              <li className="wall-item" key={line.id}>
                <div className="wall-item-main">
                  <blockquote className="wall-quote">
                    <p>{line.text}</p>
                  </blockquote>
                  <p className="wall-thought">
                    <span>on</span> “{line.thought}”
                  </p>
                  <div className="wall-meta">
                    <span>{toneLabel(line.tone)}</span>
                    {line.length ? <span>{lengthLabel(line.length)}</span> : null}
                    <span>{SOURCE_LABEL[line.source] ?? line.source}</span>
                    <span>{relativeTime(new Date(line.createdAt).getTime())}</span>
                  </div>
                </div>
                <LikeButton id={line.id} initialCount={line.likeCount} />
              </li>
            ))}
          </ul>
          {lines.length < total ? (
            <div className="wall-more-row">
              <button
                type="button"
                className="find-button find-button-small"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
