import Link from "next/link";

export function SiteHeader({ current = "home" }: { current?: "home" | "wall" }) {
  return (
    <header className="site-header">
      <div className="home-column header-inner">
        <Link className="wordmark" href="/" aria-label="Sideways home">
          <span className="wordmark-text">sideways</span>
          <span className="wordmark-dot" aria-hidden="true" />
        </Link>
        <div className="header-right">
          <span className="header-note">an ongoing fun experiment</span>
          <nav className="header-nav" aria-label="Site">
            {current === "wall" ? (
              <Link href="/">homepage</Link>
            ) : (
              <Link href="/wall">the wall</Link>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p>
        <span aria-hidden="true">✳</span> Made for the fun of finding a better
        way to say it.
      </p>
    </footer>
  );
}
