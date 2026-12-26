"use client";

import type { HistoryEntry } from "@/lib/history";
import { historyTitle, relativeTime } from "@/lib/history";
import { TONE_BY_ID } from "@/lib/domain/options";
import { truncate } from "@/lib/text";
import { Trash2 } from "lucide-react";
import { useState } from "react";

export function History({
  entries,
  ready,
  disabled = false,
  onRestore,
  onDelete,
  onClear,
}: {
  entries: HistoryEntry[];
  ready: boolean;
  disabled?: boolean;
  onRestore: (entry: HistoryEntry) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}) {
  const [showAll, setShowAll] = useState(false);

  if (!ready) return null;

  const visible = showAll ? entries : entries.slice(0, 5);

  return (
    <section className="history" aria-labelledby="history-label">
      <div className="history-head">
        <p className="history-label" id="history-label">
          Your history
        </p>
        {entries.length > 0 ? (
          <button
            type="button"
            className="history-clear"
            onClick={onClear}
            disabled={disabled}
          >
            Clear
          </button>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="history-empty">Saved lines will land here.</p>
      ) : (
        <>
          <ul className="history-list">
            {visible.map((entry) => {
              const title = historyTitle(entry.thought);
              return (
                <li className="history-entry" key={entry.id}>
                  <button
                    type="button"
                    className="history-open"
                    onClick={() => onRestore(entry)}
                    disabled={disabled}
                  >
                    <span className="history-title">{title}</span>
                    <span className="history-meta">
                      {TONE_BY_ID[entry.tone].label} · {relativeTime(entry.createdAt)}
                    </span>
                    <span className="history-preview">
                      {truncate(entry.primary.text, 96)}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="history-delete"
                    onClick={() => onDelete(entry.id)}
                    disabled={disabled}
                    aria-label={`Delete ${title}`}
                    title="Delete saved generation"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          {entries.length > 5 ? (
            <button
              type="button"
              className="history-toggle"
              onClick={() => setShowAll((current) => !current)}
              aria-expanded={showAll}
            >
              {showAll ? "Show less" : "View all"}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
