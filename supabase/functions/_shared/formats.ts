// GENERATED FILE. Do not edit.
// Source: src/lib/formats.ts
// Regenerate: npm run sync:mirrors
/**
 * Regional date and time formats: the two choices that decide how a date and a clock
 * time are WRITTEN (not which zone they are in; that is `timeZones.ts`).
 *
 *   - Date order: day first `30/12/2026`, month first `12/30/2026`, year first `2026-12-30`.
 *     German day-first uses dots (`30.12.2026`), as German readers expect.
 *   - Clock: 24 hour `19:30` or 12 hour `7:30 PM`.
 *
 * The workspace format lives in app_settings (`org_date_format`); each person can
 * override either choice on their profile (`date_order`, `clock`; null = workspace).
 * Screens and emails to one person use the person's format; contracts and share links
 * use the workspace format.
 *
 * Pure and dependency free: mirrored to `supabase/functions/_shared/formats.ts` by
 * `npm run sync:mirrors`, so the app and the emails/PDFs write dates the same way.
 */

export type DateOrder = "dmy" | "mdy" | "ymd";
export type ClockStyle = "h23" | "h12";

export interface DisplayFormat {
  dateOrder: DateOrder;
  clock: ClockStyle;
}

export const DATE_ORDERS: readonly DateOrder[] = ["dmy", "mdy", "ymd"];
export const CLOCK_STYLES: readonly ClockStyle[] = ["h23", "h12"];

/** The format every workspace had before formats were configurable. */
export const DEFAULT_FORMAT: DisplayFormat = { dateOrder: "dmy", clock: "h23" };

/** app_settings key holding a workspace's format: `{ date_order, clock }`. */
export const ORG_DATE_FORMAT_SETTING_KEY = "org_date_format";

export function isDateOrder(v: unknown): v is DateOrder {
  return v === "dmy" || v === "mdy" || v === "ymd";
}

export function isClockStyle(v: unknown): v is ClockStyle {
  return v === "h23" || v === "h12";
}

/** The workspace format from its stored setting; anything malformed reads as the default. */
export function coerceFormat(value: unknown): DisplayFormat {
  const v = (value && typeof value === "object" ? value : {}) as { date_order?: unknown; clock?: unknown };
  return {
    dateOrder: isDateOrder(v.date_order) ? v.date_order : DEFAULT_FORMAT.dateOrder,
    clock: isClockStyle(v.clock) ? v.clock : DEFAULT_FORMAT.clock,
  };
}

/** The stored shape of a workspace format. */
export function formatSettingValue(f: DisplayFormat): { date_order: DateOrder; clock: ClockStyle } {
  return { date_order: f.dateOrder, clock: f.clock };
}

/** A person's format: each of their own choices, else the workspace's. */
export function resolveFormat(
  workspace: DisplayFormat,
  personal: { date_order?: string | null; clock?: string | null } | null | undefined,
): DisplayFormat {
  return {
    dateOrder: isDateOrder(personal?.date_order) ? personal.date_order : workspace.dateOrder,
    clock: isClockStyle(personal?.clock) ? personal.clock : workspace.clock,
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const isGerman = (lang: string | undefined) => !!lang && lang.toLowerCase().startsWith("de");

/** A calendar date as numbers in the chosen order, e.g. `30/12/2026`, `12/30/2026`,
 *  `2026-12-30`, or `30.12.2026` in German. `month` is 1 based. */
export function numericDate(year: number, month: number, day: number, lang: string | undefined, f: DisplayFormat): string {
  const dd = pad2(day);
  const mm = pad2(month);
  const yyyy = String(year).padStart(4, "0");
  if (f.dateOrder === "ymd") return `${yyyy}-${mm}-${dd}`;
  if (f.dateOrder === "mdy") return `${mm}/${dd}/${yyyy}`;
  return isGerman(lang) ? `${dd}.${mm}.${yyyy}` : `${dd}/${mm}/${yyyy}`;
}

/** `numericDate` for a `YYYY-MM-DD` key (any trailing time is ignored). */
export function numericDateKey(dateKey: string, lang: string | undefined, f: DisplayFormat): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey);
  if (!m) return dateKey;
  return numericDate(Number(m[1]), Number(m[2]), Number(m[3]), lang, f);
}

/** A clock time from its parts, e.g. `19:30` or `7:30 PM` (with seconds when given). */
export function clockText(hour: number, minute: number, second: number | undefined, f: DisplayFormat): string {
  const tail = `${pad2(minute)}${second === undefined ? "" : `:${pad2(second)}`}`;
  if (f.clock === "h23") return `${pad2(hour)}:${tail}`;
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${tail} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * A 24 hour wall clock string (`19:30`, `19:30:05`, or a Postgres `19:30:00`) written in
 * the chosen clock. `keepSeconds` keeps a seconds part when the input has one; a
 * Postgres time's `:00` seconds are dropped by default. Input that is not a clock time
 * comes back unchanged.
 */
export function formatClock(hhmm: string, f: DisplayFormat, keepSeconds = false): string {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(hhmm.trim());
  if (!m) return hhmm;
  const second = keepSeconds && m[3] !== undefined ? Number(m[3]) : undefined;
  return clockText(Number(m[1]), Number(m[2]), second, f);
}

/** The `Intl.DateTimeFormat` locale whose written dates match the format and language:
 *  German stays German; English month first reads `Dec 30, 2026` (en-US), otherwise
 *  `30 Dec 2026` (en-GB). */
export function intlLocale(lang: string | undefined, f: DisplayFormat): string {
  if (isGerman(lang)) return "de-DE";
  return f.dateOrder === "mdy" ? "en-US" : "en-GB";
}

/** The `hourCycle` for `Intl.DateTimeFormat` options. */
export function hourCycle(f: DisplayFormat): "h23" | "h12" {
  return f.clock;
}

/**
 * Parse a clock time a person typed, in either style, to `HH:mm` (24 hour), or null.
 * Accepts `19:30`, `1930`, `19.30`, `7:30 pm`, `7pm`, `7:30PM`, `12 am`.
 */
export function parseClockInput(text: string): string | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  const m = /^(\d{1,2})(?:[:.h]?(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/.exec(s);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = m[2] === undefined ? 0 : Number(m[2]);
  const meridiem = m[3]?.[0];
  if (minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === "a") hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (m[2] === undefined) {
    // A bare number without am/pm is ambiguous for minutes; read it as whole hours.
    if (hour > 23) return null;
  } else if (hour > 23) {
    return null;
  }
  return `${pad2(hour)}:${pad2(minute)}`;
}
