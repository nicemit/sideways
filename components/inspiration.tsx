"use client";

import type { InspirationItem } from "@/lib/inspiration";
import { Shuffle } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

const ROTATE_MS = 10_000;
const FADE_MS = 240;
const WIDE_QUERY = "(min-width: 761px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function useMediaQuery(query: string, serverValue: boolean): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onStoreChange);
      return () => media.removeEventListener("change", onStoreChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

function subscribeToVisibility(onStoreChange: () => void) {
  document.addEventListener("visibilitychange", onStoreChange);
  return () => document.removeEventListener("visibilitychange", onStoreChange);
}

function getVisibilitySnapshot(): boolean {
  return document.visibilityState === "visible";
}

function shuffle<T>(items: readonly T[]): T[] {
  const next = [...items];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(Math.random() * (index + 1));
    const current = next[index]!;
    next[index] = next[swapWith]!;
    next[swapWith] = current;
  }
  return next;
}

export function Inspiration({
  items,
  onSelect,
  disabled = false,
  quiet = false,
}: {
  items: InspirationItem[];
  onSelect: (text: string) => void;
  disabled?: boolean;
  quiet?: boolean;
}) {
  const [rotation, setRotation] = useState(() => ({ order: items, start: 0 }));
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wide = useMediaQuery(WIDE_QUERY, true);
  const reduceMotion = useMediaQuery(REDUCED_MOTION_QUERY, false);
  const pageVisible = useSyncExternalStore(
    subscribeToVisibility,
    getVisibilitySnapshot,
    () => true,
  );
  const visibleCount = wide ? 2 : 1;

  useEffect(() => {
    return () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRotation({ order: shuffle(items), start: 0 });
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [items]);

  const advance = useCallback(() => {
    if (!ready || disabled || transitioning || items.length <= 1) return;

    const nextStart = rotation.start + visibleCount;
    const wrapped = nextStart + visibleCount > rotation.order.length;
    const next = wrapped
      ? { order: shuffle(rotation.order), start: 0 }
      : { order: rotation.order, start: nextStart };

    const apply = () => {
      setRotation(next);
      setTransitioning(false);
    };

    if (reduceMotion) {
      apply();
      return;
    }

    setTransitioning(true);
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
    fadeTimer.current = setTimeout(apply, FADE_MS);
  }, [disabled, items.length, ready, reduceMotion, rotation, transitioning, visibleCount]);

  const paused = disabled || quiet || userPaused || hovered || focused || !pageVisible;

  useEffect(() => {
    if (!ready || paused || transitioning || items.length <= 1) return;
    const timer = window.setTimeout(advance, ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [advance, items.length, paused, ready, transitioning]);

  if (items.length === 0) return null;

  const visible = rotation.order.slice(rotation.start, rotation.start + visibleCount);
  if (visible.length < visibleCount) {
    visible.push(...rotation.order.slice(0, visibleCount - visible.length));
  }

  function choose(item: InspirationItem) {
    if (!ready || disabled) return;
    setUserPaused(true);
    onSelect(item.text);
  }

  function handleShuffle() {
    if (!ready || disabled) return;
    setUserPaused(true);
    advance();
  }

  return (
    <section
      className="inspiration"
      aria-labelledby="inspiration-label"
      aria-busy={disabled}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
    >
      <div className="inspiration-head">
        <p className="inspiration-label" id="inspiration-label">
          A few sideways thoughts
        </p>
        <button
          type="button"
          className="inspiration-shuffle"
          onClick={handleShuffle}
          disabled={!ready || disabled || transitioning}
          aria-label="Show another sideways thought"
        >
          <Shuffle size={12} aria-hidden="true" />
          <span>Shuffle</span>
        </button>
      </div>

      <ul
        className={`inspiration-list${ready ? " is-ready" : ""}${
          transitioning ? " is-fading" : ""
        }`}
      >
        {visible.map((item) => (
          <li className="inspiration-item" key={item.text}>
            <button
              type="button"
              className="inspiration-line"
              onClick={() => choose(item)}
              disabled={!ready || disabled}
              title="Try this thought"
              aria-label={`Generate a comparison from: ${item.text}`}
            >
              {item.text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
