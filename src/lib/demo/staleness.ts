import { berlinDateKey } from "@/lib/dates";

/** Demo dates are seeded relative to the seed day, and the story only holds on
 *  that day: the seeded offers start flagging "expires soon" at 17:00 the next
 *  day and expire at 17:00 on day 2. So any seed older than today is stale, and
 *  the demo bar tells the rep to reset. */
export const DEMO_STALE_AFTER_DAYS = 0;

/** The `seeded_on` day the 20261130232806 migration stamps on demo orgs seeded
 *  by an earlier build (their cues target rows that no longer exist). It is not
 *  a real seed day, so the demo bar must not show it as one. */
export const DEMO_STALE_SENTINEL = "2000-01-01";

export function isDemoSeedSentinel(seededOn: string): boolean {
  return seededOn === DEMO_STALE_SENTINEL;
}

const dayNumber = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Whole Europe/Berlin calendar days between the seed day (`YYYY-MM-DD`) and
 *  `today`. Never negative: a seed date in the future counts as 0. */
export function demoStaleDays(seededOn: string, today: Date): number {
  return Math.max(0, dayNumber(berlinDateKey(today)) - dayNumber(seededOn));
}
