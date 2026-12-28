function NoteStar() {
  return (
    <svg className="maker-note-star" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 1.7c.35 3.1.5 9.4 0 12.6M2.5 4.7c2.7 1.6 8.2 5 11 6.6M13.5 4.5c-2.8 1.7-8.2 5.1-11 6.8" />
    </svg>
  );
}

export function HumanIdea() {
  return (
    <section className="maker-note home-column" aria-labelledby="motive-title">
      <div className="maker-note-intro">
        <p className="maker-note-from">
          <NoteStar />
          a note from the maker
        </p>

        <h2 id="motive-title" className="maker-note-title">
          You know those people
          <br />
          who always have the
          <br />
          <em>perfect</em> analogy<span className="maker-note-qmark">?</span>
        </h2>

        <p className="maker-note-bridge">
          I wanted to be better at making <em>ridiculous</em> comparisons.
        </p>
      </div>

      <div className="maker-note-turn" aria-hidden="true">
        <svg viewBox="0 0 120 220" fill="none" focusable="false">
          <path
            d="M4 168C40 168 34 52 60 52s20 116 56 116"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <circle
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

      <div className="maker-note-body">
        <p className="maker-note-prose">
          I&apos;ve always loved it when someone lands a comparison that&apos;s funny, clever, and
          oddly accurate — the kind that makes you stop and think,{" "}
          <em>“that&apos;s actually a brilliant way to put it.”</em> So I made Sideways: part
          experiment, part excuse to get better at making them on the fly.
        </p>

        <p className="maker-note-coda">
          Somehow, <span className="maker-note-mark">everything</span> can be compared to
          something else.
        </p>
      </div>
    </section>
  );
}
