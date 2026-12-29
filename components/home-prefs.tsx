"use client";

import { useEffect, useState } from "react";
import { featuredHidden, setFeaturedHidden } from "@/lib/wall/client";

export function HomePrefs() {
  const [showFeatured, setShowFeatured] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowFeatured(!featuredHidden());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function toggleFeatured() {
    const next = !showFeatured;
    setShowFeatured(next);
    setFeaturedHidden(!next);
  }

  return (
    <section className="home-prefs home-column" aria-label="Homepage display options">
      <span className="home-prefs-label">Show on homepage</span>
      <div className="home-prefs-options">
        <button
          type="button"
          role="switch"
          aria-checked={showFeatured}
          className={`home-toggle${showFeatured ? " is-on" : ""}`}
          onClick={toggleFeatured}
        >
          <span className="home-toggle-track" aria-hidden="true">
            <span className="home-toggle-thumb" />
          </span>
          <span>Featured wall line</span>
        </button>
      </div>
    </section>
  );
}
