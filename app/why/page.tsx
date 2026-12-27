import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/reveal";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { SITE_OG_IMAGE, SITE_SOCIAL_DESCRIPTION } from "@/lib/site";

const TITLE = "Why I made this — Sideways";
const DESCRIPTION =
  "Why Sideways exists: a fun experiment inspired by the playful comparisons in classic Top Gear UK car reviews.";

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
              I watched a lot of classic Top Gear UK. It is so much fun. The presenters used
              strange comparisons while they reviewed cars. They also used them when they talked to
              each other. That gave me an idea.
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
            <h2>The idea</h2>
            <p>
              A car review can be fun because of the words. The presenters compared a car to an
              odd object and made their point land. I thought: why not try to generate one of those
              lines?
            </p>
            <p>
              Sideways tries to write comparisons in that spirit. It connects an ordinary thing to
              an unexpected thing, then it stops. The goal is a line that is funny, clear, and a
              little sideways.
            </p>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>Why the name Sideways</h2>
            <blockquote className="prose-quote">
              <p>Cars can go sideways. Words can go sideways too.</p>
            </blockquote>
            <p>
              The name works in two ways. A car can slide sideways. A sentence can turn sideways
              too. A comparison turns a thought in a new direction and lets the reader see the same
              thing from a different angle.
            </p>
            <p>
              That double meaning felt right. Sideways is about cars, jokes, and the fun of saying
              something in a strange new way.
            </p>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>What I wanted</h2>
            <ul className="prose-list">
              <li>
                <strong>Make it fun.</strong> A good line should make you smile. It should not feel
                like a writing exam.
              </li>
              <li>
                <strong>Keep the meaning.</strong> The line must describe the same situation. It
                must not describe a different one.
              </li>
              <li>
                <strong>Make it land.</strong> The line should be clear on the first read.
              </li>
              <li>
                <strong>Stay playful.</strong> This is an experiment. It is fine to make something
                silly.
              </li>
            </ul>
          </Reveal>

          <Reveal className="prose-section" delay={70}>
            <h2>What I did not want</h2>
            <p>
              Sideways is not affiliated with Top Gear or any presenter. It does not copy their
              lines or voices. It only borrows the simple joy of an unexpected comparison.
            </p>
            <p>Sideways does not try to review cars. It can write about any thought you bring.</p>
            <p>
              Sideways does not ask for your name. It does not keep an account. A successful run
              publishes the top line and your original thought to the public wall. It does not show
              who sent it. Please leave names and private details out of your thought.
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
