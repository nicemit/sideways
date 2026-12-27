import type { Metadata } from "next";
import Link from "next/link";
import { HomePrefs } from "@/components/home-prefs";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Wall } from "@/components/wall";

export const metadata: Metadata = {
  title: "The wall — Sideways",
  description:
    "Anonymous sideways lines worth repeating. Browse comparisons from everyone who came looking for a better way to say it, sorted by likes or newest.",
};

export default function WallPage() {
  return (
    <div className="page-shell">
      <SiteHeader current="wall" />
      <main className="home-main">
        <section className="wall-hero home-column" aria-labelledby="wall-title">
          <p className="stage-label">
            <span>03</span> the wall
          </p>
          <h1 id="wall-title" className="wall-title">
            Worth repeating.
          </h1>
          <p className="wall-deck">
            Anonymous sideways lines from everyone who came looking for better words. Like the
            ones that land, then try one of your own.
          </p>
          <Link className="wall-hero-cta" href="/">
            Say it sideways <span aria-hidden="true">→</span>
          </Link>
        </section>
        <HomePrefs />
        <Wall />
      </main>
      <SiteFooter />
    </div>
  );
}
