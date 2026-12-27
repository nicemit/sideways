import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { SITE_OG_IMAGE, SITE_SOCIAL_DESCRIPTION } from "@/lib/site";

const TITLE = "How it works — Sideways";
const DESCRIPTION =
  "How Sideways works: a small agent plans each step, calls tools, scores its own comparisons, and returns the best lines.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/how-it-works" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "article",
    url: "/how-it-works",
    siteName: "Sideways",
    locale: "en_US",
    images: [{ url: SITE_OG_IMAGE, width: 1200, height: 630, alt: TITLE }],
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: SITE_SOCIAL_DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
};


const TOOLS = [
  {
    name: "analyze_intent",
    title: "Read the brief",
    body: "Find the subject, feeling, themes, and clichés to avoid.",
  },
  {
    name: "search_expressions",
    title: "Search the library",
    body: "Find existing lines with similar words or themes. Add the best matches to the candidate pool.",
  },
  {
    name: "explore_angles",
    title: "Explore angles",
    body: "Ask the model for new domains, vehicles, and example setups.",
  },
  {
    name: "generate_candidates",
    title: "Write candidates",
    body: "Ask the model for new lines from the brief, the angles, and the library references.",
  },
  {
    name: "evaluate_candidates",
    title: "Evaluate candidates",
    body: "Score each line for relevance, originality, humor, tone fit, and naturalness. Mark repeats and weak lines.",
  },
  {
    name: "refine_candidates",
    title: "Refine candidates",
    body: "Ask the model to rewrite selected lines. Keep each change note separate from the final text.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="page-shell">
      <SiteHeader current="page" />
      <main className="home-main prose-main">
        <article className="prose home-column">
          <header className="prose-hero">
            <p className="stage-label">
              <span>02</span> how it works
            </p>
            <h1 className="prose-title">
              How it <em>works.</em>
            </h1>
            <p className="prose-lede">
              Sideways uses a small agent. The agent plans each step, calls tools, and checks its
              own candidates before it answers.
            </p>
            <div className="how-flow" aria-hidden="true">
              <div className="how-flow-line">
                <span className="how-flow-orb" />
                <span className="how-flow-stop" />
                <span className="how-flow-stop" />
                <span className="how-flow-stop" />
              </div>
              <div className="how-flow-labels">
                <span>Your thought</span>
                <span>Agent tools</span>
                <span>Sideways lines</span>
              </div>
            </div>
          </header>

          <Reveal className="prose-section">
            <h2>The short version</h2>
            <ol className="prose-steps">
              <li>You write a thought. You choose a tone, setting, effect, and length.</li>
              <li>The agent reads the brief. It finds the subject and the feeling.</li>
              <li>
                The agent calls one tool at a time. A tool can search, explore an angle, write
                lines, score lines, or refine lines.
              </li>
              <li>
                The agent ranks the candidates. It returns one main line and a few alternatives
                with an explanation for each.
              </li>
            </ol>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>The tools the agent can call</h2>
            <div className="flow-steps">
              {TOOLS.map((tool, index) => (
                <div key={tool.name} className="flow-step">
                  <div className="flow-step-head">
                    <span className="flow-step-num">0{index + 1}</span>
                    <h3>{tool.title}</h3>
                  </div>
                  <p>{tool.body}</p>
                  <code className="flow-tool">{tool.name}</code>
                </div>
              ))}
            </div>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>Limits and guardrails</h2>
            <ul className="prose-list">
              <li>
                <strong>One tool per turn.</strong> The agent runs the first tool call in a model
                turn. It defers the other calls to the next turn.
              </li>
              <li>
                <strong>A shared budget.</strong> Each run has a time limit, a tool-call limit, a
                model-call limit, and a maximum result count.
              </li>
              <li>
                <strong>Clean text.</strong> The app removes evaluator notes and quality labels from
                each line. It also removes near-duplicates.
              </li>
              <li>
                <strong>A rate limit.</strong> The server allows 10 new runs per minute per client
                by default. It keeps this count in memory.
              </li>
              <li>
                <strong>Model mistakes.</strong> The app checks the structure of each result. A
                model still writes the final words.
              </li>
            </ul>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>Where the lines go</h2>
            <p>
              A successful run sends its lines to the public wall. The wall shows the line, the
              original thought, the tone, and the length. It does not store your name or account.
            </p>
            <p>
              The wall stores lines in a private Vercel Blob store. When you add a PostgreSQL
              database, the wall can use the <code>sideways_lines</code> table instead.
            </p>
            <p>
              The app can also search a small expression library when a database is connected.
              Without a database, the agent writes from the brief alone.
            </p>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>Under the hood</h2>
            <p>The app uses Next.js 16 and React 19. It runs on Vercel.</p>
            <p>
              The server calls OpenRouter. The model name comes from the{" "}
              <code>OPENROUTER_MODEL</code> environment variable. The current production model is{" "}
              <code>deepseek/deepseek-v4.1-flash</code>.
            </p>
            <p>The server sends progress to your browser with Server-Sent Events.</p>
            <p>
              You can read the source code on{" "}
              <a
                className="prose-inline-link"
                href="https://github.com/nicemit/sideways"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
              .
            </p>
          </Reveal>

          <Reveal className="prose-section prose-cta-row" delay={70}>
            <div>
              <p className="prose-kicker">Ready?</p>
              <p>Write one thought. The agent will take it from there.</p>
            </div>
            <div className="prose-cta-actions">
              <Link className="find-button find-button-small" href="/">
                Say it sideways <span aria-hidden="true">→</span>
              </Link>
              <Link className="wall-hero-cta" href="/why">
                Why I made this <span aria-hidden="true">→</span>
              </Link>
            </div>
          </Reveal>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
