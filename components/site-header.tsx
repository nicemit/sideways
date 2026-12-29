import Link from "next/link";
import { GitHubIcon } from "@/components/github-icon";
import { GITHUB_ISSUES_URL, GITHUB_URL } from "@/lib/site";

export function SiteHeader({ current = "home" }: { current?: "home" | "page" }) {
  return (
    <header className="site-header">
      <div className="home-column header-inner">
        <Link className="wordmark" href="/" aria-label="Sideways home">
          <span className="wordmark-text">sideways</span>
          <span className="wordmark-dot" aria-hidden="true" />
        </Link>
        <div className="header-right">
          <span className="header-note">edited by hand</span>
          <nav className="header-nav" aria-label="Site">
            {current === "home" ? (
              <Link href="/wall">the wall</Link>
            ) : (
              <Link href="/">homepage</Link>
            )}
            <a
              className="header-github"
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Sideways on GitHub"
              title="View source on GitHub"
            >
              <GitHubIcon size={14} />
            </a>
          </nav>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p className="site-footer-colophon">
        Colophon: an LLM drafts candidate lines under strict editing rules, and every entry shown
        here is selected and checked by hand.
      </p>
      <p className="site-footer-invite">
        Have a better thought, a fix, or an opinion?{" "}
        <a href={GITHUB_ISSUES_URL} target="_blank" rel="noopener noreferrer">
          <GitHubIcon size={12} />
          <span>Share it on GitHub</span>
        </a>
      </p>
      <p className="site-footer-links">
        <Link href="/why">why i made this</Link>
        <Link href="/how-it-works">how it works</Link>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          <GitHubIcon size={12} />
          <span>GitHub</span>
        </a>
      </p>
    </footer>
  );
}
