// Share link expiry, on the calendar of the show date's zone.
//
// The share dialog picks a calendar day; the link stays valid until that day
// ends in the date's zone (its city's zone, else the workspace zone, else
// Europe/Berlin; SQL show_date_time_zone). The edge computes the instant with
// `endOfDayIn(zone, day)` from _shared/timeZones.ts, so the browser's time zone
// never matters. Allowed days run from today to today + 90, today in that zone.
import { DEFAULT_TIME_ZONE, dateKeyIn, safeZone } from "../_shared/timeZones.ts";

/** Latest allowed expiry day, counted in days from today (in the date's zone). */
export const MAX_EXPIRY_DAYS = 90;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar day written as YYYY-MM-DD (no time, no padding slack). */
export function isIsoDay(day: string): boolean {
  const m = ISO_DAY.exec(day);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** `day` plus `n` calendar days (pure date arithmetic, no time zone involved). */
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The org's default for when a new share link ends (`run_of_show_defaults.share_expiry`):
 * the day after the show date, the show date plus 7, or the show date itself.
 */
export const SHARE_EXPIRY_OPTIONS = ["day_after", "week_after", "show_day"] as const;
export type ShareExpiryOption = typeof SHARE_EXPIRY_OPTIONS[number];

/**
 * The share_expiry option of a stored `run_of_show_defaults` value. Anything that is
 * not an object with a known option (absent setting, bad shape) gives `day_after`.
 */
export function parseShareExpiryOption(value: unknown): ShareExpiryOption {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "day_after";
  const option = (value as Record<string, unknown>).share_expiry;
  return (SHARE_EXPIRY_OPTIONS as readonly unknown[]).includes(option) ? option as ShareExpiryOption : "day_after";
}

/**
 * Default expiry day for `option` (default `day_after`):
 *  - `day_after`: the day after the show date; `week_after`: the show date plus 7;
 *    for both, a day that is not after today (in `zone`) becomes tomorrow.
 *  - `show_day`: the show date; a day before today becomes tomorrow (today stays).
 * Capped at today + 90 so the default is always allowed. The same rule runs in the
 * share dialog (`defaultShareExpiryDay` in src/lib/runOfShow/publicView.ts).
 */
export function defaultExpiryDay(
  showDate: string,
  now: Date,
  option: ShareExpiryOption = "day_after",
  zone: string = DEFAULT_TIME_ZONE,
): string {
  const today = dateKeyIn(safeZone(zone), now);
  const latest = addDays(today, MAX_EXPIRY_DAYS);
  const offset = option === "week_after" ? 7 : option === "show_day" ? 0 : 1;
  let day = addDays(showDate.slice(0, 10), offset);
  const tooEarly = option === "show_day" ? day < today : day <= today;
  if (tooEarly) day = addDays(today, 1);
  return day > latest ? latest : day;
}

/** True when `day` is a real YYYY-MM-DD day from today to today + 90 (today in `zone`, default Berlin). */
export function isAllowedExpiryDay(day: string, now: Date, zone: string = DEFAULT_TIME_ZONE): boolean {
  if (!isIsoDay(day)) return false;
  const today = dateKeyIn(safeZone(zone), now);
  // Lexical compare is correct for zero-padded ISO days.
  return day >= today && day <= addDays(today, MAX_EXPIRY_DAYS);
}
