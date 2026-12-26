import { Generator } from "@/components/generator";

export default function Home() {
  return (
    <div className="page-shell">
      <header className="site-header">
        <div className="home-column header-inner">
          <a className="wordmark" href="#" aria-label="Sideways home">
            <span className="wordmark-text">sideways</span>
            <span className="wordmark-dot" aria-hidden="true" />
          </a>
          <span className="header-note">an ongoing experiment</span>
        </div>
      </header>

      <main className="home-main">
        <section className="intro home-column" aria-labelledby="hero-title">
          <h1 id="hero-title">
            Say it <em>sideways.</em>
          </h1>
          <p className="intro-deck">
            For the things you can feel but can&apos;t quite say. We&apos;ll take
            it from there.
          </p>
        </section>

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

      <footer className="site-footer">
        <p>
          <span aria-hidden="true">✳</span> Made for the fun of finding a better
          way to say it.
        </p>
      </footer>
    </div>
  );
}
