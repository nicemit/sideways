import { FeaturedLine } from "@/components/featured-line";
import { Generator } from "@/components/generator";
import { HumanIdea } from "@/components/human-idea";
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
              <svg viewBox="0 0 20 100" fill="currentColor" focusable="false">
                <defs>
                  <mask id="sideways-katana-wrap">
                    <rect width="20" height="100" fill="#fff" />
                    <g stroke="#000" strokeWidth="0.55" strokeLinecap="round">
                      <path d="M8.4 78.6L11.8 77.2" />
                      <path d="M8.4 83.2L11.8 81.8" />
                      <path d="M8.4 87.8L11.8 86.4" />
                      <path d="M8.4 92.4L11.8 91" />
                    </g>
                  </mask>
                </defs>
                <path d="M7.9 70C7.9 50 8 26 7.2 7L6.9 1L9.9 5.3C10.9 22 11.6 47 11.9 70Z" />
                <rect x="3.2" y="69.4" width="13.6" height="1.9" rx="0.95" />
                <path
                  d="M7.9 71.3H12.3V95.4C12.3 96.4 11.6 97.1 10.8 97.1H9.4C8.6 97.1 7.9 96.4 7.9 95.4Z"
                  mask="url(#sideways-katana-wrap)"
                />
                <path
                  d="M12.2 80C14.1 80.6 14.3 84.2 13.4 87.2C12.7 89.3 13.4 91.6 13.1 94.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.75"
                  strokeLinecap="round"
                />
                <path
                  d="M13.1 94.4C13.8 95.3 13.7 96.8 13.2 97.6M12.4 94C12 95.1 12 96 12.1 96.8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="0.65"
                  strokeLinecap="round"
                />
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

        <HumanIdea />
      </main>

      <SiteFooter />
    </div>
  );
}
