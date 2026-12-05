/** Shared main-slot deficit helpers.
 *
 *  The calendar surface measures a date's main-slot gap two legitimately
 *  different ways, and this module is the single home for both so the formulas
 *  can never drift apart inline again:
 *
 *  - {@link openToOfferSlots} — "parts nobody covers yet". A confirmed
 *    booking, an accepted offer, and an ask still before its deadline all
 *    count as covering, understudies included. This is the casting-action number behind the Needs-you queue
 *    ("you still need to cast N people").
 *  - {@link unconfirmedSlots} — "slots not yet confirmed". Accepted/pending
 *    offers still count as unfilled. This is the fill-progress number shown by
 *    the Season load bar / KPI and the Week unfilled flag, and it deliberately
 *    matches the fill meter beside them (which fills on `confirmedMain`).
 *
 *  The two agree only while no offers are in flight; an offer in flight is
 *  "handled" for casting but still "unconfirmed" for progress. Callers pick the
 *  metric that matches what sits next to it on screen — do not swap one for the
 *  other to make cross-lens numbers line up.
 */

/**
 * How often a query that feeds `covering` re-reads booking counts. An ask counts while
 * its deadline is ahead, and nothing in the database changes the moment it passes (the
 * hourly expiry sweep cancels it later), so only a re-read drops a lapsed ask.
 */
export const COVERING_REFETCH_MS = 5 * 60_000;

/** Structural slot counts — a superset of `ProducerDateEntry`, so any entry
 *  satisfies it, but the offer counts and `covering` are optional so callers
 *  that only track confirmed fill (e.g. a Season cell) can pass just the two
 *  fields {@link unconfirmedSlots} needs. */
export interface SlotCounts {
  mainSlots: number;
  confirmedMain: number;
  acceptedMain?: number;
  pendingMain?: number;
  /** Everyone covering the date (see `DateBookingCounts.covering`). Required
   *  by {@link openToOfferSlots}; optional here only for callers that never
   *  reach it. */
  covering?: number;
}

/** What {@link openToOfferSlots} reads: the main parts and everyone covering them. */
export type CoveringCounts = Required<Pick<SlotCounts, 'mainSlots' | 'covering'>>;

/** Main parts nobody covers, floored at 0. Drives the Needs-you action queue.
 *  This is the shared at-risk rule (Today, the hourly server alert,
 *  `_shared/tierFill.ts`): understudy bookings cover main parts too, and an ask
 *  past its deadline does not. `covering` is required, with no main-only
 *  fallback, so this count cannot drift from that rule. */
export function openToOfferSlots(entry: CoveringCounts): number {
  return Math.max(0, entry.mainSlots - entry.covering);
}

/** Main slots not yet confirmed (accepted/pending offers still count as
 *  unconfirmed), floored at 0. Drives the Season load bar / KPI and the Week
 *  unfilled flag, matching the confirmed-fill meter beside them. */
export function unconfirmedSlots(entry: SlotCounts): number {
  return Math.max(0, entry.mainSlots - entry.confirmedMain);
}
