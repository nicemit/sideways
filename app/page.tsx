import { FeaturedLine } from "@/components/featured-line";
import { Generator } from "@/components/generator";
import { SiteFooter, SiteHeader } from "@/components/site-header";

export default function Home() {
  return (
    <div className="page-shell">
      <SiteHeader />

      <main className="home-main">
        <section className="intro home-column" aria-labelledby="hero-title">
          <h1 id="hero-title">
            Say it <em>sideways.</em>
          </h1>
          <p className="intro-deck">
            <span className="intro-katana" aria-hidden="true">
              <svg viewBox="0 0 14 100" fill="currentColor" focusable="false">
                <path d="M7.2 1C6.6 24 7.2 50 6.5 70H9.6C9 50 8.4 24 7.2 1Z" />
                <rect x="1" y="70" width="12" height="2.2" rx="1.1" />
                <path d="M6.1 72.2H9.9V93C9.9 95 8.9 95.8 8 95.8C7.1 95.8 6.1 95 6.1 93Z" />
                <rect x="5.4" y="95" width="5.2" height="3" rx="1.2" />
              </svg>
            </span>
            For when a plain sentence isn&apos;t cutting it... say it{" "}
            <em>sideways</em>.
          </p>
        </section>

        <FeaturedLine />

        <div className="studio home-column">
          <section className="studio-input" aria-labelledby="thought-label">
            <p className="stage-label" id="thought-label">
              <span>01</span> the thought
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
              <span>02</span> the line
            </p>
            <div id="results-root" />
            <div className="output-idle" aria-hidden="true">
              <p className="idle-note">for instance</p>
              <p className="idle-thought">A car that looks fast and isn&apos;t.</p>
              <p className="idle-line">All spoiler, no hurry.</p>
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
