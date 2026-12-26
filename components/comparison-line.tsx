"use client";

import type { ComparisonResult } from "@/lib/agent/types";
import { Check, Copy } from "lucide-react";

export function ComparisonLine({
  comparison,
  index,
  copied,
  onCopy,
}: {
  comparison: ComparisonResult;
  index: number;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <li className="result-line">
      <span className="line-number" aria-hidden="true">
        {String(index + 1).padStart(2, "0")}
      </span>
      <blockquote className="line-quote">
        <p>{comparison.text}</p>
      </blockquote>
      <button
        type="button"
        className={`copy-line${copied ? " is-copied" : ""}`}
        onClick={onCopy}
        aria-label={copied ? "Copied" : `Copy line ${index + 1}`}
      >
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      </button>
    </li>
  );
}
