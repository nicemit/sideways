import type { CuratedEntry } from "@/data/curated-entries";

export function CuratedEntries({ entries }: { entries: readonly CuratedEntry[] }) {
  return (
    <ol className="curated-list">
      {entries.map((entry, index) => (
        <li className="curated-entry" key={entry.id}>
          <span className="curated-number">{String(index + 1).padStart(2, "0")}</span>
          <div className="curated-entry-body">
            <p className="curated-thought">{entry.thought}</p>
            <p className="curated-line">{entry.line}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
