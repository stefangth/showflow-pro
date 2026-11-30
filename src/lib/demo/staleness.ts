import { berlinDateKey } from "@/lib/dates";

/** Demo dates are seeded relative to the seed day, and the story only holds on
 *  that day: the seeded offers start flagging "expires soon" that evening and
 *  expire on day 2. So any seed older than today is stale, and the demo bar tells
 *  the rep to reset. */
export const DEMO_STALE_AFTER_DAYS = 0;

const dayNumber = (key: string): number => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Whole Europe/Berlin calendar days between the seed day (`YYYY-MM-DD`) and
 *  `today`. Never negative: a seed date in the future counts as 0. */
export function demoStaleDays(seededOn: string, today: Date): number {
  return Math.max(0, dayNumber(berlinDateKey(today)) - dayNumber(seededOn));
}
