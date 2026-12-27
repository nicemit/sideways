"use client";

import { useEffect, useState } from "react";

const STAGES = [
  {
    label: "Read",
    tool: "analyze_intent",
    detail: "Find the subject, the feeling, and the point to avoid.",
  },
  {
    label: "Search",
    tool: "search_expressions",
    detail: "Look for library lines with similar words or themes.",
  },
  {
    label: "Angles",
    tool: "explore_angles",
    detail: "Ask for an unexpected domain or vehicle.",
  },
  {
    label: "Write",
    tool: "generate_candidates",
    detail: "Draft new candidate lines from the brief.",
  },
  {
    label: "Score",
    tool: "evaluate_candidates",
    detail: "Rank each line for clarity, humor, and fit.",
  },
  {
    label: "Refine",
    tool: "refine_candidates",
    detail: "Tighten the best lines and drop weak ones.",
  },
  {
    label: "Final",
    tool: "finalizer",
    detail: "Choose the shortlist and explain each line.",
  },
];

const STAGE_MS = 1800;

function LoopIcon() {
  return (
    <svg
      className="how-agent-loop-icon"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-3-6.7" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function HowAgent() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % STAGES.length);
    }, STAGE_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const stage = STAGES[active]!;
  const progress = (active / (STAGES.length - 1)) * 100;

  return (
    <div
      className="how-agent"
      aria-hidden="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="how-agent-head">
        <span className="how-agent-kicker">
          <LoopIcon />
          <span>agent loop</span>
        </span>
        <span className="how-agent-status">
          <span className="how-agent-status-label">{stage.label}</span>
          <code>{stage.tool}</code>
        </span>
      </div>

      <div className="how-agent-track">
        <div className="how-agent-rail">
          <span className="how-agent-fill" style={{ width: `${progress}%` }} />
        </div>
        {STAGES.map((item, index) => (
          <div
            key={item.label}
            className={`how-agent-step${index === active ? " is-active" : ""}${
              index < active ? " is-past" : ""
            }`}
          >
            <span className="how-agent-dot" />
            <span className="how-agent-label">{item.label}</span>
          </div>
        ))}
      </div>

      <div className="how-agent-detail">
        <span className="how-agent-detail-kicker">now</span>
        <span className="how-agent-detail-text">{stage.detail}</span>
      </div>

      <p className="how-agent-caption">
        One tool per turn. The agent can skip, repeat, or refine before it finalizes.
      </p>
    </div>
  );
}
