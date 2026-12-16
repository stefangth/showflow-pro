// Share link expiry, on the Europe/Berlin calendar.
//
// The share dialog picks a calendar day; the link stays valid until that day
// ends in Berlin. The edge computes the instant so the browser's time zone
// never matters. Allowed days run from today to today + 90 (Berlin).
import { berlinDateKey } from "../_shared/tierFill.ts";

/** Latest allowed expiry day, counted in days from today (Berlin). */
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

/** Berlin's offset from UTC in milliseconds at the instant `at`. */
function berlinOffsetMs(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wallAsUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The instant 24:00 Europe/Berlin of `day` (that is, 00:00 of the next day).
 * Midnight never falls in a DST gap in Berlin (the switches happen at 02:00 and
 * 03:00), so one offset correction is exact.
 */
export function berlinEndOfDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const midnightAsUtc = Date.UTC(y, m - 1, d + 1);
  const guess = new Date(midnightAsUtc - berlinOffsetMs(new Date(midnightAsUtc)));
  return new Date(midnightAsUtc - berlinOffsetMs(guess));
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
 *    for both, a day that is not after today (Berlin) becomes tomorrow.
 *  - `show_day`: the show date; a day before today becomes tomorrow (today stays).
 * Capped at today + 90 so the default is always allowed. The same rule runs in the
 * share dialog (`defaultShareExpiryDay` in src/lib/runOfShow/publicView.ts).
 */
export function defaultExpiryDay(showDate: string, now: Date, option: ShareExpiryOption = "day_after"): string {
  const today = berlinDateKey(now);
  const latest = addDays(today, MAX_EXPIRY_DAYS);
  const offset = option === "week_after" ? 7 : option === "show_day" ? 0 : 1;
  let day = addDays(showDate.slice(0, 10), offset);
  const tooEarly = option === "show_day" ? day < today : day <= today;
  if (tooEarly) day = addDays(today, 1);
  return day > latest ? latest : day;
}

/** True when `day` is a real YYYY-MM-DD day from today to today + 90 (Berlin). */
export function isAllowedExpiryDay(day: string, now: Date): boolean {
  if (!isIsoDay(day)) return false;
  const today = berlinDateKey(now);
  // Lexical compare is correct for zero-padded ISO days.
  return day >= today && day <= addDays(today, MAX_EXPIRY_DAYS);
}
