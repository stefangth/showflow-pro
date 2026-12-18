/**
 * Shared date helpers — enforce DDMMYYYY display + timezone-safe parsing.
 *
 * All `show_dates.date` and `availability.date` columns are PG `date` (no TZ),
 * so we must parse them with an explicit `T00:00:00` to avoid UTC drift.
 */
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import i18n from '@/i18n';
import { clockIn, dateKeyIn, isTimeZone, zoneOffsetMinutes } from '@/lib/timeZones';
import { DEFAULT_FORMAT, formatClock, intlLocale, numericDate, type DisplayFormat } from '@/lib/formats';

/**
 * The viewer's date and time format (date order + 12/24 hour clock): their profile
 * choice, else the workspace's. Set once per render of the app shell by
 * `useViewerFormatBridge`; public pages (share links) set the workspace format.
 */
let viewerFormat: DisplayFormat = DEFAULT_FORMAT;

export function setViewerFormat(next: DisplayFormat | null | undefined): void {
  viewerFormat = next ?? DEFAULT_FORMAT;
}

/** The format the shared formatters currently write in. */
export function getViewerFormat(): DisplayFormat {
  return viewerFormat;
}

const lang = (): string => i18n.language ?? 'en';
const monthFirst = (): boolean => viewerFormat.dateOrder === 'mdy';

/**
 * The viewer's time zone for personal moments (answer-by deadlines, chat, notifications,
 * "saved at" stamps): their profile choice, else this device. Set once per render of the
 * app shell by `useViewerTimeZoneBridge`; undefined means the browser's own zone.
 */
let viewerZone: string | undefined;

export function setViewerTimeZone(zone: string | null | undefined): void {
  viewerZone = isTimeZone(zone) ? zone : undefined;
}

/**
 * A Date whose local fields read the wall clock of the viewer's zone, for date-fns
 * `format` (which only formats in the browser zone). Use it only to format, never to
 * compute with: the instant it holds is shifted.
 */
export function inViewerZone(at: Date): Date {
  if (!viewerZone || Number.isNaN(at.getTime())) return at;
  const shift = zoneOffsetMinutes(viewerZone, at) + at.getTimezoneOffset();
  return new Date(at.getTime() + shift * 60000);
}

/**
 * The date-fns locale for the app's active language, or `undefined` (date-fns'
 * enUS default) for English. Read from the i18n singleton at call time so a
 * language switch reformats weekday names without threading a locale through
 * every call site. Only the weekday name is language-dependent; the dd/MM/yyyy
 * and yyyy-MM-dd shapes below are numeric and locale-invariant, so they never
 * pass this.
 */
export function dfLocale() {
  return i18n.language?.startsWith('de') ? de : undefined;
}

/** Parse a `YYYY-MM-DD` string into a local-midnight Date (timezone-safe). */
export function parseDateOnly(dateStr: string): Date {
  return new Date(dateStr + 'T00:00:00');
}

/** Format a `YYYY-MM-DD` string (or Date) as numbers in the viewer's date order:
 *  `30/12/2026`, `12/30/2026`, `2026-12-30`, or `30.12.2026` in German. */
export function formatDateDMY(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return numericDate(d.getFullYear(), d.getMonth() + 1, d.getDate(), lang(), viewerFormat);
}

/**
 * Format a full ISO timestamp (e.g. a `timestamptz` column like
 * `show_date_offer_tiers.opened_at`) as `dd/MM/yyyy`, using the **UTC** calendar
 * date so the result is deterministic across browser timezones.
 *
 * Use this — NOT `formatDateDMY` — for timestamp values: `formatDateDMY` is for
 * date-only `YYYY-MM-DD` strings and appends `T00:00:00`, which turns a full
 * timestamp into an Invalid Date (and date-fns `format` then throws). Pinning to
 * UTC also avoids the per-user drift that a local-timezone `new Date(input)`
 * would cause near midnight.
 */
export function formatTimestampDMY(input: string): string {
  const d = new Date(input);
  return numericDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), lang(), viewerFormat);
}

/** Format an ISO timestamp in the app language's date and time, e.g.
 *  `23 Apr 2026, 14:30` (`23. Apr. 2026, 14:30` in German). English pins to
 *  `en-GB` (day-first) rather than the bare `'en'` code, which resolves to
 *  US-style month-first `M/D/YYYY` — a real ambiguity on hire-order documents
 *  ("03/04" = 3 Apr vs 4 Mar). Matches `formatDayMonthShortYear`'s explicit
 *  regional locale so date order stays day-first regardless of the visitor's
 *  browser region. */
export function formatTimestampLocal(input: string): string {
  return new Intl.DateTimeFormat(intlLocale(lang(), viewerFormat), {
    dateStyle: "medium", timeStyle: "short", hourCycle: viewerFormat.clock, timeZone: viewerZone,
  }).format(new Date(input));
}

/** Format just the local time of an ISO timestamp, e.g. `17:00` (`17:00` in
 *  German). For compact "expires at" labels where the day is already implied. */
export function formatTimeShort(input: string): string {
  return formatClock(clockIn(viewerZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, new Date(input)), viewerFormat);
}

/** A Postgres `time` value (`19:30:00`) as the clock time people read (`19:30`). Session
 *  times are wall-clock values with no date or zone, so this is a plain cut, not a
 *  timezone conversion. */
export function formatClockTime(time: string): string {
  return formatClock(time.slice(0, 5), viewerFormat);
}

/** A 24 hour wall clock (`19:30`, `19:30:05`) in the viewer's clock (`7:30 PM`).
 *  `keepSeconds` keeps a seconds part when the input has one. */
export function formatWallClock(hhmm: string, keepSeconds = false): string {
  return formatClock(hhmm, viewerFormat, keepSeconds);
}

/** The wall clock of an instant in `zone`, written in the viewer's clock, e.g. `7:30 PM`.
 *  Display only: `clockIn` stays the 24 hour value for anything that computes. */
export function formatClockIn(zone: string, at: Date, seconds = false): string {
  return formatClock(clockIn(zone, at, seconds), viewerFormat, seconds);
}

/** Format with weekday + dd/MM/yyyy, e.g. `Mon, 23/04/2026` (`Mo, 23/04/2026` in German). */
export function formatDateWithWeekday(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return `${format(d, 'EEE', { locale: dfLocale() })}, ${formatDateDMY(d)}`;
}

/** Format a date-only string/Date as the full month name + year, e.g. `April 2026`
 *  (`April 2026` / `März 2026` in German). Weekday-free calendar header. */
export function formatMonthYear(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return format(d, 'MMMM yyyy', { locale: dfLocale() });
}

/** Format a date-only string/Date as a zero-padded day + short month + year, e.g.
 *  `23 Apr 2026` (`23 Apr. 2026` in German). Unlike `formatDayMonthShortYear`
 *  (Intl, no zero-pad, `de` day-period) this keeps the date-fns `dd MMM yyyy`
 *  shape, so English output is byte-identical to the previous inline `format`. */
export function formatDayMonthYear(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return format(d, monthFirst() ? 'MMM d, yyyy' : 'dd MMM yyyy', { locale: dfLocale() });
}

/** Format a date-only string/Date as full weekday + day + full month + year, e.g.
 *  `Thursday, 23 April 2026` (`Donnerstag, 23 April 2026` in German). */
export function formatFullWeekdayDate(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return format(d, monthFirst() ? 'EEEE, MMMM d, yyyy' : 'EEEE, d MMMM yyyy', { locale: dfLocale() });
}

/** Convert a Date back to `YYYY-MM-DD` (used as DB key). */
export function toDateKey(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

/** Localized short weekday name for a `YYYY-MM-DD` string or Date, e.g. `Mon` / `Mo`. */
export function weekdayShort(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return format(d, 'EEE', { locale: dfLocale() });
}

/** The seven short weekday labels in Monday-first order (the app's week start),
 *  localized to the active language. 2024-01-01 is a Monday. */
export function weekdayShortLabels(): string[] {
  return Array.from({ length: 7 }, (_, i) => format(new Date(2024, 0, 1 + i), 'EEE', { locale: dfLocale() }));
}

/** Localized single-letter weekday initial for a `YYYY-MM-DD` string or Date,
 *  e.g. `M` (Mon), `S` (Sun). Derived from the date itself, so callers keyed on
 *  `getDay()` stay correct in every locale without a fixed initials array. */
export function weekdayNarrow(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  return format(d, 'EEEEE', { locale: dfLocale() });
}

/** Format a date-only string/Date as day + short month + year, e.g. `23 Apr 2026`
 *  (`23. Apr. 2026` in German). English keeps the en-GB day-first order. */
export function formatDayMonthShortYear(input: string | Date): string {
  const d = typeof input === 'string' ? parseDateOnly(input) : input;
  const locale = i18n.language?.startsWith('de') ? 'de' : intlLocale(lang(), viewerFormat);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

/**
 * True iff `date` is strictly before the start of `today` — a date-only,
 * timezone-safe comparison (via `toDateKey`, so time-of-day on either side is
 * ignored). Today itself is never "past". `today` defaults to `new Date()`.
 */
export function isPastDate(date: Date, today: Date = new Date()): boolean {
  return toDateKey(date) < toDateKey(today);
}

/**
 * The calendar date (YYYY-MM-DD) `date` falls on in `zone`. A specific show
 * date's "today / past / expiry day" reads pass that date's zone
 * (`zoneForDate`, city else workspace); org-wide "today" reads (Today board,
 * autopilot, quick start) pass the workspace zone (`useOrgTimeZone`). This is
 * the same day the edge runtime computes with `_shared/timeZones.ts`.
 */
export function dateKeyInZone(date: Date, zone: string): string {
  return dateKeyIn(zone, date);
}

/** Wall-clock time of an ISO timestamp in `zone` as `HH:mm`. */
export function formatTimeIn(input: string, zone: string): string {
  return formatClockIn(zone, new Date(input));
}

/**
 * Shared "dimmed but interactive" class for a past-date row/card/cell.
 * Deliberately opacity-only — never combine with `pointer-events-none` — so
 * past dates stay fully clickable across every surface that uses it.
 */
export const PAST_DATE_TINT = 'opacity-60';

/**
 * The past-date tint, applied by construction: returns `PAST_DATE_TINT` when
 * `date` is in the past, else `undefined`. Every row/card that wants the
 * shared "past but still clickable" treatment should splice this into its
 * `cn(...)` call instead of hand-writing `isPastDate(...) && PAST_DATE_TINT`
 * -- the inline form is easy to forget on a new surface (it was, repeatedly),
 * where this helper can only be skipped by name. Accepts `null` for a row
 * whose date could not be parsed (never tinted). `today` defaults to
 * `new Date()`, same as `isPastDate`.
 */
export function pastRowClassName(date: Date | null, today: Date = new Date()): string | undefined {
  return date && isPastDate(date, today) ? PAST_DATE_TINT : undefined;
}
