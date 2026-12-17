// GENERATED FILE. Do not edit.
// Source: src/lib/timeZones.ts
// Regenerate: npm run sync:mirrors
// Time zone helpers shared by the app and (via sync:mirrors) the edge runtime.
//
// One rule (docs/superpowers/plans/2026-12-17-time-zones.md): venue things use
// the date's zone (the city's zone, else the workspace zone); personal things use
// the person's zone. Show dates and session times are zone-less wall clock, so
// these helpers convert a wall clock in a zone to an instant and back.
//
// Pure: no window, no DOM, only Intl. Keep it that way so Deno can import it.

export const DEFAULT_TIME_ZONE = "Europe/Berlin";

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function fmt(zone: string, opts: Intl.DateTimeFormatOptions, locale = "en-GB"): Intl.DateTimeFormat {
  const key = `${locale}|${zone}|${JSON.stringify(opts)}`;
  let f = formatterCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: zone });
    formatterCache.set(key, f);
  }
  return f;
}

/** True when `Intl` knows the IANA name. */
export function isTimeZone(zone: string | null | undefined): zone is string {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The zone when valid, else the fallback (Berlin by default). */
export function safeZone(zone: string | null | undefined, fallback: string = DEFAULT_TIME_ZONE): string {
  return isTimeZone(zone) ? zone : fallback;
}

/** The device zone, or Berlin when the runtime cannot tell. */
export function detectedTimeZone(): string {
  return safeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** Every IANA zone the runtime knows (falls back to a short list on old runtimes). */
export function allTimeZones(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  return fn ? fn("timeZone") : [DEFAULT_TIME_ZONE, "Europe/London", "Europe/Vienna", "Europe/Zurich", "America/New_York"];
}

function parts(zone: string, at: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of fmt(zone, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }, "en-US").formatToParts(at)) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return out;
}

/** Minutes the zone is ahead of UTC at `at`. */
export function zoneOffsetMinutes(zone: string, at: Date = new Date()): number {
  const p = parts(zone, at);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}

/** "GMT+1", "GMT-5", "GMT+5:30", "GMT+0". */
export function zoneOffsetLabel(zone: string, at: Date = new Date()): string {
  const m = zoneOffsetMinutes(zone, at);
  const sign = m < 0 ? "-" : "+";
  const abs = Math.abs(m);
  const h = Math.floor(abs / 60);
  const min = abs % 60;
  return `GMT${sign}${h}${min ? `:${String(min).padStart(2, "0")}` : ""}`;
}

/** "Berlin" from "Europe/Berlin", "New York" from "America/New_York". */
export function zoneCity(zone: string): string {
  return (zone.split("/").pop() ?? zone).replace(/_/g, " ");
}

// German names for big touring cities whose IANA id uses the English one.
const CITY_ALIASES: Record<string, string> = {
  wien: "Europe/Vienna", "zürich": "Europe/Zurich", lissabon: "Europe/Lisbon", "brüssel": "Europe/Brussels",
  prag: "Europe/Prague", warschau: "Europe/Warsaw", rom: "Europe/Rome", kopenhagen: "Europe/Copenhagen",
  athen: "Europe/Athens", moskau: "Europe/Moscow", bukarest: "Europe/Bucharest", belgrad: "Europe/Belgrade",
};

/** The IANA zone named after a city ("London" -> "Europe/London"), if there is one. */
export function zoneForCityName(name: string): string | undefined {
  const key = name.trim().toLowerCase();
  if (key.length < 3) return undefined;
  return CITY_ALIASES[key] ?? allTimeZones().find((z) => zoneCity(z).toLowerCase() === key);
}

/** "Europe" from "Europe/Berlin"; "" for "UTC". */
export function zoneRegion(zone: string): string {
  return zone.includes("/") ? zone.split("/")[0].replace(/_/g, " ") : "";
}

/** Calendar day "YYYY-MM-DD" of `at` in `zone`. */
export function dateKeyIn(zone: string, at: Date): string {
  const p = parts(zone, at);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Hour 0..23 of `at` in `zone`. */
export function hourIn(zone: string, at: Date): number {
  return parts(zone, at).hour;
}

/** Wall clock "19:30" (or "19:30:05") of `at` in `zone`. */
export function clockIn(zone: string, at: Date, seconds = false): string {
  return fmt(zone, { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hourCycle: "h23" }).format(at);
}

/**
 * The instant a venue wall clock ("2026-12-16" + "19:30") happens in `zone`.
 * A time inside a spring-forward gap resolves forward (02:30 becomes 03:30),
 * as Postgres does.
 */
export function wallClockToInstant(dateKey: string, hhmm: string, zone: string): Date {
  const [y, mo, d] = dateKey.split("-").map(Number);
  const [h, mi, s] = hhmm.split(":").map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  const first = asUtc - zoneOffsetMinutes(zone, new Date(asUtc)) * 60000;
  const second = asUtc - zoneOffsetMinutes(zone, new Date(first)) * 60000;
  // In a gap the two guesses differ; the later instant is the forward resolution.
  return new Date(Math.max(first, second));
}

/** A venue wall clock seen from another zone, with the day shift (+1 next day). */
export function convertWallClock(
  dateKey: string,
  hhmm: string,
  fromZone: string,
  toZone: string,
): { time: string; dateKey: string; dayShift: number } {
  const instant = wallClockToInstant(dateKey, hhmm, fromZone);
  const toKey = dateKeyIn(toZone, instant);
  const dayShift = Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${dateKey}T00:00:00Z`)) / 86400000);
  return { time: clockIn(toZone, instant), dateKey: toKey, dayShift };
}

/** The first instant after `dateKey` ends in `zone` (midnight that night). */
export function endOfDayIn(zone: string, dateKey: string): Date {
  const next = new Date(`${dateKey}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return wallClockToInstant(next.toISOString().slice(0, 10), "00:00", zone);
}

/** The zone a show date's venue times are in: its city's zone, else the workspace zone. */
export function zoneForDate(
  date: { city?: { time_zone?: string | null } | null } | null | undefined,
  orgZone: string | null | undefined,
): string {
  return safeZone(date?.city?.time_zone, safeZone(orgZone));
}

/** True when two zones show a different wall clock at `at`. */
export function zonesDiffer(a: string, b: string, at: Date = new Date()): boolean {
  return zoneOffsetMinutes(a, at) !== zoneOffsetMinutes(b, at);
}
