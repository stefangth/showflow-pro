/**
 * Shared tier-fill math for the booking-engine watchers
 * (tier-at-risk-watcher + expire-offers).
 *
 * Why this exists (M2 fix): both watchers used to compare a PER-TIER pending/accepted
 * count against `main_cast_slots + understudy_slots`. That was wrong on three counts:
 *
 *   1. `open-offer-tier` only ever creates primary (`is_understudy:false`) offers, and
 *      those fill `main_cast_slots` — the understudy count is NOT what an offer tier is
 *      trying to fill. Including `understudy_slots` inflated the requirement and produced
 *      false "unfillable" / escalation alarms.
 *   2. Manual bookings carry `offer_tier = NULL`, so a per-tier `.eq('offer_tier', …)`
 *      count made them invisible — a date fully covered by hand still looked empty.
 *   3. With two tiers open, tier-2's small count was compared against the full
 *      requirement, so a healthy date (filled by tier-1) tripped the alarm on tier-2.
 *
 * The fix: the requirement for a primary offer tier is `main_cast_slots`; "can this date
 * still fill" is judged against accepted/confirmed bookings from ALL sources for the date
 * (any tier, including manual `offer_tier IS NULL`), not just the current tier.
 */
import { DEFAULT_TIME_ZONE, dateKeyIn, safeZone, zoneForDate } from "./timeZones.ts";

export interface ShowSlots {
  main_cast_slots: number | null;
  understudy_slots: number | null;
}

/** A booking row as far as the fill math is concerned. */
export interface BookingLike {
  status?: string | null;
  offer_tier?: number | null;
  offer_expires_at?: string | null;
}

/**
 * The number of slots a primary (non-understudy) offer tier is trying to fill.
 *
 * `open-offer-tier` inserts only `is_understudy:false` offers, which fill the main cast,
 * so the denominator is `main_cast_slots` — NOT `main_cast_slots + understudy_slots`.
 *
 * Returns `null` when the show is unconfigured (main_cast_slots is null); callers must
 * skip the tier in that case (same contract as before).
 */
export function requiredPrimarySlots(slots: ShowSlots): number | null {
  if (slots.main_cast_slots === null || slots.main_cast_slots === undefined) return null;
  return slots.main_cast_slots;
}

/** Accepted holds: soft_booked or confirmed. Counts EVERY row passed in (all sources). */
export function countAccepted(bookings: BookingLike[]): number {
  return bookings.filter((b) => b.status === "soft_booked" || b.status === "confirmed").length;
}

/** Live offers: still 'suggested'. Counts every row passed in. */
export function countPending(bookings: BookingLike[]): number {
  return bookings.filter((b) => b.status === "suggested").length;
}

/**
 * Live (not-yet-expired) pending offers relative to `now`.
 * A suggested booking with no `offer_expires_at`, or one whose expiry is strictly in the
 * future, is still live; one whose expiry is <= now has effectively lapsed.
 */
export function countPendingNotExpired(bookings: BookingLike[], now: Date): number {
  return bookings.filter(
    (b) => b.status === "suggested" && (!b.offer_expires_at || new Date(b.offer_expires_at) > now),
  ).length;
}

/**
 * The earliest calendar day (YYYY-MM-DD) that is "today" anywhere at `now`: today at
 * UTC-12, the last zone to change day. A cross-org DB prefilter on `date >=` this
 * never drops a date that is still today in its own zone; the per-date guard
 * (isFutureOrToday with the date's zone) then makes the exact call.
 */
export function earliestTodayKey(now: Date): string {
  return dateKeyIn("Etc/GMT+12", now);
}

/**
 * The zone a show_date row's venue runs in: its city's zone, else the org's
 * workspace zone, else Europe/Berlin (mirrors SQL show_date_time_zone()). Pass a row
 * selected with `city:cities(time_zone), organization:organizations(time_zone)`.
 */
export function showDateZone(sd: {
  city?: { time_zone?: string | null } | null;
  organization?: { time_zone?: string | null } | null;
}): string {
  return zoneForDate(sd, sd.organization?.time_zone ?? null);
}

/**
 * Whether a show_date's calendar date is today or in the future in `zone` (the
 * date's zone: city, else workspace; default Europe/Berlin, the zone of an org that
 * never set one). `date` is a plain 'YYYY-MM-DD' string (as stored on show_dates).
 * Past dates return false so the watchers stop re-alerting on dates that can no
 * longer be booked.
 */
export function isFutureOrToday(
  date: string | null | undefined,
  now: Date,
  zone: string = DEFAULT_TIME_ZONE,
): boolean {
  if (!date) return false;
  // Lexical compare is correct for zero-padded ISO date strings.
  return date.slice(0, 10) >= dateKeyIn(safeZone(zone), now);
}
