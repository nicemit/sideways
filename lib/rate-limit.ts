type Bucket = { timestamps: number[] };

const globalStore = globalThis as unknown as { __sidewaysRateLimiter?: Map<string, Bucket> };
const buckets = globalStore.__sidewaysRateLimiter ?? new Map<string, Bucket>();
globalStore.__sidewaysRateLimiter = buckets;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInMs: number;
}

/**
 * Lightweight per-instance sliding-window limiter. It protects the server-side
 * API key from casual abuse. A multi-instance deployment should also use a
 * shared edge or Redis-based limiter.
 */
export function checkRateLimit(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitResult {
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const cutoff = now - windowMs;
  bucket.timestamps = bucket.timestamps.filter((timestamp) => timestamp > cutoff);
  const allowed = bucket.timestamps.length < maxRequests;
  if (allowed) bucket.timestamps.push(now);
  buckets.set(key, bucket);

  if (buckets.size > 10_000) {
    for (const [bucketKey, value] of buckets) {
      if (value.timestamps.length === 0 || value.timestamps[value.timestamps.length - 1]! <= cutoff) {
        buckets.delete(bucketKey);
      }
    }
  }

  const oldest = bucket.timestamps[0] ?? now;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    resetInMs: Math.max(0, oldest + windowMs - now),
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
