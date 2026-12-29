import { CuratedEntries } from "@/components/curated-entries";
import { FeaturedLine } from "@/components/featured-line";
import { Generator } from "@/components/generator";
import { HumanIdea } from "@/components/human-idea";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { CURATED_ENTRIES } from "@/data/curated-entries";

export default function Home() {
  return (
    <div className="page-shell">
      <SiteHeader />

      <main className="home-main">
        <section className="intro home-column" aria-labelledby="hero-title">
          <p className="pamphlet-kicker">Sideways · a workshop sheet for tired phrases</p>
          <h1 id="hero-title">
            Say it <em>sideways.</em>
          </h1>
          <p className="intro-deck">
            For when a plain sentence isn&apos;t cutting it, say it <em>sideways</em>.
          </p>
        </section>

        <section className="curated home-column" aria-labelledby="curated-title">
          <header className="section-head">
            <p className="stage-label">
              <span>01</span> selected entries
            </p>
            <h2 id="curated-title">Six lines worth keeping.</h2>
            <p className="section-deck">
              Six fixed examples. Add your own thought at the drafting desk below.
            </p>
          </header>
          <CuratedEntries entries={CURATED_ENTRIES} />
        </section>

        <div className="studio home-column">
          <section className="studio-input" aria-labelledby="thought-label">
            <p className="stage-label" id="thought-label">
              <span>02</span> your thought
            </p>
            <Generator />
          </section>

          <div className="studio-turn" aria-hidden="true">
            <svg viewBox="0 0 120 220" fill="none" focusable="false">
              <path
                d="M4 168C40 168 34 52 60 52s20 116 56 116"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <circle
                className="turn-wheel"
                cx="116"
                cy="168"
                r="6"
                stroke="currentColor"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
              <circle className="turn-hub" cx="116" cy="168" r="1.8" fill="currentColor" />
            </svg>
          </div>

          <section className="studio-output" aria-labelledby="line-label">
            <p className="stage-label" id="line-label">
              <span>03</span> the line
            </p>
            <div id="results-root" />
            <div className="output-idle" aria-hidden="true">
              <p className="idle-note">for instance</p>
              <p className="idle-thought">A self-checkout that thinks your bag is stealing.</p>
              <p className="idle-line">
                Three beeps, one assistant, and the queue behind you loses faith.
              </p>
            </div>
          </section>
        </div>

        <FeaturedLine />
        <HumanIdea />
      </main>

      <SiteFooter />
    </div>
  );
}
