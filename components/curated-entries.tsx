import type { CuratedEntry } from "@/data/curated-entries";

export function CuratedEntries({ entries }: { entries: readonly CuratedEntry[] }) {
  return (
    <ol className="curated-list">
      {entries.map((entry, index) => (
        <li className="curated-entry" key={entry.id}>
          <div className="curated-entry-meta">
            <span className="curated-number" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="curated-format">{entry.format}</span>
          </div>
          <p className="curated-thought">{entry.thought}</p>
          <p className="curated-line">{entry.line}</p>
        </li>
      ))}
    </ol>
  );
}
