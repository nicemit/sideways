import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { SITE_OG_IMAGE, SITE_SOCIAL_DESCRIPTION } from "@/lib/site";

const TITLE = "Why I made this — Sideways";
const DESCRIPTION =
  "Why Sideways exists: a small, fun experiment in finding clearer, sharper, and funnier ways to say a plain thought.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/why" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "article",
    url: "/why",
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

export default function WhyPage() {
  return (
    <div className="page-shell">
      <SiteHeader current="page" />
      <main className="home-main prose-main">
        <article className="prose home-column">
          <header className="prose-hero">
            <p className="stage-label">
              <span>01</span> why
            </p>
            <h1 className="prose-title">
              Why I made <em>Sideways.</em>
            </h1>
            <p className="prose-lede">
              I built Sideways for fun. I wanted a small tool that helps me find a better way to
              say a plain thought.
            </p>
            <svg className="prose-turn" viewBox="0 0 720 110" fill="none" aria-hidden="true" focusable="false">
              <path
                d="M6 86C120 86 108 24 190 24s64 62 142 62 62-58 146-58 78 42 232 42"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              <circle cx="190" cy="24" r="4" fill="currentColor" />
            </svg>
          </header>

          <Reveal className="prose-section">
            <h2>A plain sentence has a limit</h2>
            <p>
              A plain sentence can give the facts. It can also miss the feeling. A comparison can
              show the feeling with a concrete image.
            </p>
            <p>
              I do not want a random joke. I want a line that keeps the meaning and makes the
              reader stop for a second.
            </p>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>What I wanted</h2>
            <ul className="prose-list">
              <li>
                <strong>Keep the meaning.</strong> The line must describe the same situation. It
                must not describe a different one.
              </li>
              <li>
                <strong>Make it land.</strong> The line should be clear on the first read. A good
                line feels simple after you hear it.
              </li>
              <li>
                <strong>Show the work.</strong> The agent explains each candidate in plain words.
              </li>
              <li>
                <strong>Stay playful.</strong> This is an experiment. It is not a writing exam.
              </li>
            </ul>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>What I did not want</h2>
            <p>
              Sideways does not copy a named presenter, show, or writer. It uses one simple idea:
              connect an ordinary thing to an unexpected thing, then stop.
            </p>
            <p>
              Sideways does not ask for your name. It does not keep an account. When you publish a
              line to the wall, the wall shows the line and your original thought. It does not show
              who sent it.
            </p>
          </Reveal>

          <Reveal className="prose-section prose-cta-row" delay={70}>
            <div>
              <p className="prose-kicker">Try the tool</p>
              <p>Write one thought. Pick a tone and a length. Read the result.</p>
            </div>
            <div className="prose-cta-actions">
              <Link className="find-button find-button-small" href="/">
                Say it sideways <span aria-hidden="true">→</span>
              </Link>
              <Link className="wall-hero-cta" href="/how-it-works">
                How it works <span aria-hidden="true">→</span>
              </Link>
            </div>
          </Reveal>
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}
