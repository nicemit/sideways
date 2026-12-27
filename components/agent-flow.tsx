"use client";

import { useEffect, useState } from "react";

const TOOLS = [
  {
    name: "analyze_intent",
    short: "Read",
    title: "Read the brief",
    body: "Find the subject, feeling, themes, and clichés to avoid.",
  },
  {
    name: "search_expressions",
    short: "Search",
    title: "Search the library",
    body: "Find existing lines with similar words or themes. Add the best matches to the candidate pool.",
  },
  {
    name: "explore_angles",
    short: "Angles",
    title: "Explore angles",
    body: "Ask the model for new domains, vehicles, and example setups.",
  },
  {
    name: "generate_candidates",
    short: "Write",
    title: "Write candidates",
    body: "Ask the model for new lines from the brief, the angles, and the library references.",
  },
  {
    name: "evaluate_candidates",
    short: "Score",
    title: "Evaluate candidates",
    body: "Score each line for relevance, originality, humor, tone fit, and naturalness. Mark repeats and weak lines.",
  },
  {
    name: "refine_candidates",
    short: "Refine",
    title: "Refine candidates",
    body: "Ask the model to rewrite selected lines. Keep each change note separate from the final text.",
  },
];

const STEP_MS = 1800;

export function AgentFlow() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % TOOLS.length);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [paused]);

  const progress = (active / (TOOLS.length - 1)) * 100;

  return (
    <div
      className="agent-flow"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="agent-loop" aria-hidden="true">
        <div className="agent-loop-head">
          <span>Agent plan</span>
          <span className="agent-loop-status">{TOOLS[active]!.title}</span>
        </div>
        <div className="agent-loop-track">
          <div className="agent-loop-rail">
            <span className="agent-loop-fill" style={{ width: `${progress}%` }} />
          </div>
          {TOOLS.map((tool, index) => (
            <div
              key={tool.name}
              className={`agent-loop-node${index === active ? " is-active" : ""}${
                index < active ? " is-past" : ""
              }`}
            >
              <span className="agent-loop-dot" />
              <span className="agent-loop-label">{tool.short}</span>
            </div>
          ))}
        </div>
        <p className="agent-loop-caption">
          The agent chooses one tool per turn. It can skip a step or call one again.
        </p>
      </div>

      <div className="flow-steps">
        {TOOLS.map((tool, index) => (
          <div
            key={tool.name}
            className={`flow-step${index === active ? " is-active" : ""}`}
          >
            <div className="flow-step-head">
              <span className="flow-step-num">0{index + 1}</span>
              <h3>{tool.title}</h3>
            </div>
            <p>{tool.body}</p>
            <code className="flow-tool">{tool.name}</code>
          </div>
        ))}
      </div>
    </div>
  );
}
