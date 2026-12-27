type Bucket = {
  timestamps: number[];
  retentionMs: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const globalStore = globalThis as unknown as { __sidewaysRateLimiter?: Map<string, Bucket> };
const buckets = globalStore.__sidewaysRateLimiter ?? new Map<string, Bucket>();
globalStore.__sidewaysRateLimiter = buckets;

export interface RateLimitRule {
  /** Maximum requests allowed in the short window. */
  maxRequests: number;
  /** Short window length in milliseconds. */
  windowMs: number;
  /** Optional maximum requests in a rolling 24-hour window. */
  dailyMax?: number;
}

export type RateLimitScope = "minute" | "day";

export interface RateLimitResult {
  allowed: boolean;
  blockedBy: RateLimitScope | null;
  remaining: number;
  dailyRemaining: number | null;
  resetInMs: number;
}

function cleanup(now: number): void {
  if (buckets.size <= 10_000) return;
  for (const [bucketKey, value] of buckets) {
    const last = value.timestamps[value.timestamps.length - 1];
    if (last === undefined || last <= now - value.retentionMs) {
      buckets.delete(bucketKey);
    }
  }
}

/**
 * Lightweight per-instance sliding-window limiter. It protects the server-side
 * API key from casual abuse. Memory is not shared between serverless instances
 * and resets on cold starts, so a multi-instance deployment should also add a
 * shared edge or Redis-based limiter.
 */
export function checkRateLimit(key: string, rule: RateLimitRule, now = Date.now()): RateLimitResult {
  const { maxRequests, windowMs, dailyMax } = rule;
  const retentionMs = dailyMax === undefined ? windowMs : Math.max(windowMs, DAY_MS);
  const bucket = buckets.get(key) ?? { timestamps: [], retentionMs };
  bucket.retentionMs = retentionMs;

  const retentionCutoff = now - retentionMs;
  bucket.timestamps = bucket.timestamps.filter((timestamp) => timestamp > retentionCutoff);

  const minuteCutoff = now - windowMs;
  const timestampsInWindow = bucket.timestamps.filter((timestamp) => timestamp > minuteCutoff);
  const dailyHits = bucket.timestamps.length;
  const minuteHits = timestampsInWindow.length;

  if (dailyMax !== undefined && dailyHits >= dailyMax) {
    const oldest = bucket.timestamps[0] ?? now;
    buckets.set(key, bucket);
    return {
      allowed: false,
      blockedBy: "day",
      remaining: Math.max(0, maxRequests - minuteHits),
      dailyRemaining: 0,
      resetInMs: Math.max(0, oldest + DAY_MS - now),
    };
  }

  if (minuteHits >= maxRequests) {
    const oldestInWindow = timestampsInWindow[0] ?? now;
    buckets.set(key, bucket);
    return {
      allowed: false,
      blockedBy: "minute",
      remaining: 0,
      dailyRemaining: dailyMax === undefined ? null : Math.max(0, dailyMax - dailyHits),
      resetInMs: Math.max(0, oldestInWindow + windowMs - now),
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  cleanup(now);

  const activeInWindow = timestampsInWindow.length;
  const firstInWindow = timestampsInWindow[0] ?? now;
  return {
    allowed: true,
    blockedBy: null,
    remaining: Math.max(0, maxRequests - activeInWindow - 1),
    dailyRemaining: dailyMax === undefined ? null : Math.max(0, dailyMax - dailyHits - 1),
    resetInMs: Math.max(0, firstInWindow + windowMs - now),
  };
}

export function resetRateLimiter(): void {
  buckets.clear();
}

export function clientKeyFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "local";
}
