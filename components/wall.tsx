"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LikeButton } from "@/components/like-button";
import { LENGTH_BY_ID, TONE_BY_ID } from "@/lib/domain/options";
import { relativeTime } from "@/lib/history";
import { WALL_PAGE_SIZE, type WallLine, type WallListResponse, type WallSort } from "@/lib/wall/types";

const SOURCE_LABEL: Record<string, string> = {
  generated: "fresh ink",
  retrieved: "from the vault",
  adapted: "vault remix",
};

function pageWindow(current: number, total: number): Array<number | "gap"> {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index);
  const pages = new Set<number>([0, total - 1, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 0 && page < total).sort((a, b) => a - b);
  const out: Array<number | "gap"> = [];
  for (const page of sorted) {
    const previous = out[out.length - 1];
    if (typeof previous === "number" && page - previous > 1) out.push("gap");
    out.push(page);
  }
  return out;
}

export function Wall({ initialData }: { initialData?: WallListResponse } = {}) {
  const [sort, setSort] = useState<WallSort>(initialData?.sort ?? "top");
  const [page, setPage] = useState(
    initialData && initialData.offset > 0 ? Math.floor(initialData.offset / WALL_PAGE_SIZE) : 0,
  );
  const [lines, setLines] = useState<WallLine[]>(initialData?.lines ?? []);
  const [total, setTotal] = useState(initialData?.total ?? 0);
  const [available, setAvailable] = useState(initialData?.available ?? true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    initialData ? "ready" : "loading",
  );
  const skipFirstFetch = useRef(Boolean(initialData));

  useEffect(() => {
    if (skipFirstFetch.current) {
      skipFirstFetch.current = false;
      return;
    }
    const controller = new AbortController();
    let active = true;
    fetch(`/api/lines?sort=${sort}&limit=${WALL_PAGE_SIZE}&offset=${page * WALL_PAGE_SIZE}`, {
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
  }, [sort, page]);

  const totalPages = Math.max(1, Math.ceil(total / WALL_PAGE_SIZE));

  function changeSort(nextSort: WallSort) {
    if (nextSort === sort) return;
    setStatus("loading");
    setPage(0);
    setSort(nextSort);
  }

  function goToPage(nextPage: number) {
    if (nextPage === page || nextPage < 0 || nextPage >= totalPages) return;
    setStatus("loading");
    setPage(nextPage);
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
            onClick={() => changeSort("top")}
          >
            Most liked
          </button>
          <button
            type="button"
            className={`wall-tab${sort === "new" ? " is-active" : ""}`}
            aria-pressed={sort === "new"}
            onClick={() => changeSort("new")}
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
                  <p className="wall-thought">
                    <span>thought</span> “{line.thought}”
                  </p>
                  <blockquote className="wall-quote">
                    <p>{line.text}</p>
                  </blockquote>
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
          {total > WALL_PAGE_SIZE ? (
            <nav className="wall-pagination" aria-label="Wall pages">
              <button
                type="button"
                className="wall-page-arrow"
                onClick={() => goToPage(page - 1)}
                disabled={page === 0}
                aria-label="Previous page"
              >
                ←
              </button>
              <div className="wall-page-numbers">
                {pageWindow(page, totalPages).map((item, index) =>
                  item === "gap" ? (
                    <span className="wall-page-gap" key={`gap-${index}`} aria-hidden="true">
                      …
                    </span>
                  ) : (
                    <button
                      type="button"
                      key={item}
                      className={`wall-page-number${item === page ? " is-active" : ""}`}
                      onClick={() => goToPage(item)}
                      aria-current={item === page ? "page" : undefined}
                      aria-label={`Page ${item + 1}`}
                    >
                      {item + 1}
                    </button>
                  ),
                )}
              </div>
              <button
                type="button"
                className="wall-page-arrow"
                onClick={() => goToPage(page + 1)}
                disabled={page + 1 >= totalPages}
                aria-label="Next page"
              >
                →
              </button>
            </nav>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
