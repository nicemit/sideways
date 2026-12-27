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
        <label className="home-pref">
          <input type="checkbox" checked={showFeatured} onChange={toggleFeatured} />
          <span>Featured wall line</span>
        </label>
        <label className="home-pref">
          <input type="checkbox" checked={showSuggestions} onChange={toggleSuggestions} />
          <span>Thought suggestions</span>
        </label>
      </div>
    </section>
  );
}
