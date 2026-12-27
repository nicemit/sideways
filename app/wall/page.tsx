import type { Metadata } from "next";
import Link from "next/link";
import { HomePrefs } from "@/components/home-prefs";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { Wall } from "@/components/wall";
import { SITE_OG_IMAGE } from "@/lib/site";
import { listWallLines } from "@/lib/wall/store";
import { WALL_PAGE_SIZE, type WallListResponse } from "@/lib/wall/types";

export const dynamic = "force-dynamic";

const WALL_TITLE = "The wall — Sideways";
const WALL_DESCRIPTION =
  "Anonymous sideways lines worth repeating. Browse comparisons from everyone who came looking for a better way to say it, sorted by likes or newest.";

export const metadata: Metadata = {
  title: WALL_TITLE,
  description: WALL_DESCRIPTION,
  alternates: { canonical: "/wall" },
  openGraph: {
    title: WALL_TITLE,
    description: WALL_DESCRIPTION,
    type: "website",
    url: "/wall",
    siteName: "Sideways",
    locale: "en_US",
    images: [{ url: SITE_OG_IMAGE, width: 1200, height: 630, alt: WALL_TITLE }],
  },
  twitter: {
    card: "summary_large_image",
    title: WALL_TITLE,
    description: WALL_DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
};

export default async function WallPage() {
  let initialData: WallListResponse;
  try {
    initialData = await listWallLines({ sort: "top", limit: WALL_PAGE_SIZE, offset: 0 });
  } catch {
    initialData = {
      lines: [],
      total: 0,
      sort: "top",
      limit: WALL_PAGE_SIZE,
      offset: 0,
      available: false,
    };
  }
  return (
    <div className="page-shell">
      <SiteHeader current="page" />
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
        <Wall initialData={initialData} />
      </main>
      <SiteFooter />
    </div>
  );
}
