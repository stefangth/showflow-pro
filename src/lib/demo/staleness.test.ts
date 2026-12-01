import { describe, it, expect } from "vitest";
import { demoStaleDays, DEMO_STALE_AFTER_DAYS, DEMO_STALE_SENTINEL, isDemoSeedSentinel } from "@/lib/demo/staleness";

describe("demoStaleDays", () => {
  const today = new Date("2026-11-30T10:00:00.000Z");

  it("is 0 on the seed day", () => {
    expect(demoStaleDays("2026-11-30", today)).toBe(0);
  });

  it("counts whole Berlin calendar days", () => {
    expect(demoStaleDays("2026-11-27", today)).toBe(3);
  });

  it("uses the Berlin day, not UTC (23:30 UTC is already tomorrow in Berlin)", () => {
    expect(demoStaleDays("2026-11-30", new Date("2026-11-30T23:30:00.000Z"))).toBe(1);
  });

  it("is never negative for a future seed date", () => {
    expect(demoStaleDays("2026-12-05", today)).toBe(0);
  });

  it("warns when the seed is from yesterday", () => {
    // The story only holds on the seed day: seeded offers flag "expires soon" that
    // evening and expire on day 2, so any seed older than today is stale.
    expect(demoStaleDays("2026-11-29", today) > DEMO_STALE_AFTER_DAYS).toBe(true);
  });

  it("does not warn on the seed day", () => {
    expect(demoStaleDays("2026-11-30", today) > DEMO_STALE_AFTER_DAYS).toBe(false);
  });
});

describe("isDemoSeedSentinel", () => {
  it("is the 2000-01-01 day the backfill migration stamps on old seeds", () => {
    expect(DEMO_STALE_SENTINEL).toBe("2000-01-01");
    expect(isDemoSeedSentinel(DEMO_STALE_SENTINEL)).toBe(true);
  });

  it("is false for a real seed day", () => {
    expect(isDemoSeedSentinel("2026-11-29")).toBe(false);
  });

  it("a sentinel seed is always stale", () => {
    expect(demoStaleDays(DEMO_STALE_SENTINEL, new Date("2026-11-30T10:00:00.000Z")) > DEMO_STALE_AFTER_DAYS).toBe(true);
  });
});
