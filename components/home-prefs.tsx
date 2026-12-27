"use client";

import { useEffect, useState } from "react";
import {
  featuredHidden,
  setFeaturedHidden,
  setSuggestionsHidden,
  suggestionsHidden,
} from "@/lib/wall/client";

export function HomePrefs() {
  const [showFeatured, setShowFeatured] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setShowFeatured(!featuredHidden());
      setShowSuggestions(!suggestionsHidden());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function toggleFeatured() {
    const next = !showFeatured;
    setShowFeatured(next);
    setFeaturedHidden(!next);
  }

  function toggleSuggestions() {
    const next = !showSuggestions;
    setShowSuggestions(next);
    setSuggestionsHidden(!next);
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
        <button
          type="button"
          role="switch"
          aria-checked={showSuggestions}
          className={`home-toggle${showSuggestions ? " is-on" : ""}`}
          onClick={toggleSuggestions}
        >
          <span className="home-toggle-track" aria-hidden="true">
            <span className="home-toggle-thumb" />
          </span>
          <span>Thought suggestions</span>
        </button>
      </div>
    </section>
  );
}
