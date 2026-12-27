import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, clientKeyFromHeaders, resetRateLimiter } from "@/lib/rate-limit";

const MINUTE = 60_000;
const DAY = 24 * 60 * 60 * 1000;
const rule = { maxRequests: 5, windowMs: MINUTE, dailyMax: 15 };

beforeEach(() => {
  resetRateLimiter();
});

describe("checkRateLimit", () => {
  it("allows 5 requests per minute and blocks the 6th until the window passes", () => {
    const start = Date.UTC(2026, 0, 1, 0, 0, 0);
    for (let index = 0; index < 5; index += 1) {
      const result = checkRateLimit("203.0.113.10", rule, start + index * 1_000);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(4 - index);
      expect(result.dailyRemaining).toBe(14 - index);
    }

    const blocked = checkRateLimit("203.0.113.10", rule, start + 5_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockedBy).toBe("minute");
    expect(blocked.remaining).toBe(0);
    expect(blocked.dailyRemaining).toBe(10);
    expect(blocked.resetInMs).toBe(55_000);

    const afterMinute = checkRateLimit("203.0.113.10", rule, start + 60_001);
    expect(afterMinute.allowed).toBe(true);
    expect(afterMinute.dailyRemaining).toBe(9);
  });

  it("caps a client at 15 requests per rolling day even across minutes", () => {
    const start = Date.UTC(2026, 0, 1, 0, 0, 0);
    for (let index = 0; index < 15; index += 1) {
      const result = checkRateLimit("203.0.113.11", rule, start + index * 61_000);
      expect(result.allowed).toBe(true);
      expect(result.dailyRemaining).toBe(14 - index);
    }

    const blocked = checkRateLimit("203.0.113.11", rule, start + 15 * 61_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockedBy).toBe("day");
    expect(blocked.dailyRemaining).toBe(0);
    expect(blocked.resetInMs).toBe(DAY - 15 * 61_000);

    // The oldest request leaves the rolling 24h window after a full day.
    const afterDay = checkRateLimit("203.0.113.11", rule, start + DAY + 1);
    expect(afterDay.allowed).toBe(true);
    expect(afterDay.dailyRemaining).toBe(0);
  });

  it("keeps separate counters per client and supports rules without a daily cap", () => {
    const start = Date.UTC(2026, 0, 1, 0, 0, 0);
    const first = checkRateLimit("client-a", rule, start);
    const second = checkRateLimit("client-b", rule, start);
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(second.dailyRemaining).toBe(14);

    const likeRule = { maxRequests: 2, windowMs: MINUTE };
    expect(checkRateLimit("likes", likeRule, start).allowed).toBe(true);
    expect(checkRateLimit("likes", likeRule, start + 1).allowed).toBe(true);
    const blocked = checkRateLimit("likes", likeRule, start + 2);
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockedBy).toBe("minute");
    expect(blocked.dailyRemaining).toBeNull();
  });
});

describe("clientKeyFromHeaders", () => {
  it("uses the first forwarded address and falls back to x-real-ip", () => {
    expect(
      clientKeyFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" })),
    ).toBe("203.0.113.5");
    expect(clientKeyFromHeaders(new Headers({ "x-real-ip": "203.0.113.6" }))).toBe("203.0.113.6");
    expect(clientKeyFromHeaders(new Headers())).toBe("local");
  });
});
