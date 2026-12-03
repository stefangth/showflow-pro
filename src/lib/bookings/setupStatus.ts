// Client-only booking-setup readiness for the guided-onboarding rail (design 1a).
//
// Deliberately SEPARATE from the engine's own gates. The coverage rule mirrors
// resolveTierLadder in supabase/functions/_shared/eligibility.ts (show-scoped
// show_cast_eligibility priorities win outright, else the org-wide
// cast_city_priority for the city) and only ever OVER-reports: it drives an
// affordance, and open-offer-tier remains authoritative.

import type { TFunction } from "i18next";
import { showSlots } from "@/lib/settings";

export type BookingSetupStepKey = "flow" | "people" | "slots" | "ladder" | "eligibility" | "timing" | "shows";
/** What an outstanding step costs the org, in that org's own vocabulary. "offers" and
 *  "booking" are the SAME hard gate seen under two flows: an org that runs offers reads the
 *  specific consequence, a direct-book org (which never opens a tier) reads the general one
 *  that is true either way. "filling" is the soft one: the pipeline still runs. `null` is
 *  not only "soft": a step can cost a given org nothing at all (see `blockFor`). */
export type BlockKind = "offers" | "booking" | "filling" | null;

export interface BookingSetupStep {
  key: BookingSetupStepKey;
  done: boolean;
  block: BlockKind;
}

export interface BookingSetupStatus {
  steps: BookingSetupStep[];
  doneCount: number;
  totalCount: number;
  /** Every offers-blocking step is done: a tier can open. */
  canOffer: boolean;
  /** Every step is done: the rail retires. */
  complete: boolean;
  /** Count of future non-cancelled dates with no city set. Advisory only, NOT a step and
   *  NOT part of `canOffer`/`complete`: such a date can never be offered by the engine
   *  (`open-offer-tier` benign-exits with "no city"), but it is a per-date data gap, not an
   *  org-setup failure, so it never gates readiness — the /get-running board surfaces it as
   *  a non-blocking advisory instead. 0 while coverage is unread. */
  datesWithoutCity: number;
  /** The org has at least one non-cancelled date. Distinguishes a first-run org from
   *  an established one between seasons; `datesWithoutCity` cannot, since it is 0 for
   *  both. */
  hasAnyDates: boolean;
}

export interface LadderCoverageInputs {
  /** (show, city) of every future non-cancelled date; city may be null. */
  futurePairs: { showId: string; cityId: string | null }[];
  /** show_cast_eligibility rows with a non-null priority. */
  showPriorities: { showId: string; cityId: string; castId: string; priority: number }[];
  /** cast_city_priority rows for the org. */
  cityPriorities: { cityId: string; castId: string; priority: number }[];
  /** Ids of casts with at least one ACTIVE member. A cast nobody active belongs to
   *  cannot be asked (open-offer-tier only offers active artists), so ranking it first
   *  leaves the pair uncovered however the ladder reads. */
  nonEmptyCastIds: string[];
}

export interface CoverageResult {
  /** Pairs with a city whose effective ladder has no tier-1 cast. */
  uncoveredPairs: { showId: string; cityId: string }[];
  /** At least one future date has no city assigned. */
  hasNullCity: boolean;
}

export interface BookingSetupStatusInput {
  /** The org has its OWN booking_flow row AND that flow is active (inheriting the classic
   *  default, or a paused/off flow, is not a choice). */
  flowChosen: boolean;
  /** The org has at least one show of ANY status (active, archived, or draft). This is the
   *  "not a blank org" signal: it distinguishes a never-configured org (→ the data-driven
   *  steps stay outstanding, an honest 0-of-N) from a configured org that simply has no
   *  ACTIVE shows or no UPCOMING dates right now (e.g. between seasons). */
  hasAnyShows: boolean;
  /** active shows-with-slots; undefined while unread. Slots is done only when the org has
   *  shows (hasAnyShows) and every active show has a main slot count set. Understudy is
   *  optional, so a main-only show (understudy_slots NULL) counts as configured. */
  shows: { main_cast_slots: number | null; understudy_slots: number | null }[] | null | undefined;
  /** The org has its own row for all three timing keys. */
  timingChosen: boolean;
  /** undefined while unread → ladder/eligibility reported outstanding. */
  coverage: LadderCoverageInputs | null | undefined;
  /** How many ACTIVE artists the org has on its roster (fetchArtistCount scopes to
   *  `status = 'active'`, the same population open-offer-tier reads, so this gate cannot
   *  clear for an org whose whole roster is parked). `null` = unreadable (loading or a
   *  failed read) and is treated as 0, so the step reports outstanding rather than falsely
   *  done. */
  artistCount: number | null;
  /** How many non-cancelled dates the org has, past or future. `null` = unreadable
   *  (loading or a failed read) and is treated as 0, so a step reports outstanding
   *  rather than falsely done. */
  dateCount: number | null;
  /** Whether this org's resolved flow runs offers (`booking_flow.artist_acceptance`).
   *  `null` = not read yet. It changes no step's DONE-ness, only what an outstanding step
   *  costs: the wording of the hard gate `people` holds under either flow, and whether
   *  `ladder` is a gate at all (it is one only for an org that opens tiers). See `blockFor`,
   *  which is the single place both of those are decided. */
  artistAcceptance: boolean | null;
}

/** Display title per step, shared by the rail and the producer waiting card so a rename
 *  lands in exactly one place. Reads the `onboarding` catalog (`steps.<key>.title`) via the
 *  passed translator, the same keys `buildBookingOnboarding` uses, so a title is worded once. */
export function stepTitles(t: TFunction<"onboarding">): Record<BookingSetupStepKey, string> {
  return {
    flow: t("steps.flow.title"),
    people: t("steps.people.title"),
    slots: t("steps.slots.title"),
    ladder: t("steps.ladder.title"),
    eligibility: t("steps.eligibility.title"),
    timing: t("steps.timing.title"),
    shows: t("steps.shows.title"),
  };
}

const STEP_ORDER: BookingSetupStepKey[] = ["shows", "slots", "flow", "people", "ladder", "eligibility", "timing"];

/** The two wordings of the same hard gate. Both are counted by `canOffer`, so which one a
 *  step carries changes what the chip says and nothing else. */
const HARD_BLOCKS: readonly BlockKind[] = ["offers", "booking"];

/**
 * What an outstanding step costs THIS org, read from its flow.
 *
 * Two different questions are answered here, and they were briefly answered the same way,
 * which is what made the ladder chip false:
 *
 * - `people` is a hard gate under every preset. An empty roster means there is nobody to
 *   offer a date to AND nobody to book one to. Only the WORDING branches: a direct-book org
 *   never opens a tier, so "Blocks offers" would name a pipeline it does not run, while
 *   "Blocks booking" is true either way (and so is also what an unread flow says, since it
 *   cannot become false once the flow lands).
 *
 * - `ladder` is not a gate for a direct-book org at all. `cast_city_priority`, and the
 *   `priority` column on `show_cast_eligibility`, are read by `resolveTierLadder`
 *   (supabase/functions/_shared/eligibility.ts) and by `fetchOfferTiers`
 *   (src/data/bookings.ts): both exist only to open a tier. The direct-book picker is
 *   `deriveDirectBookList` (src/lib/bookings.ts) over `useEligibleArtists`, which reads the
 *   cast ROWS and ignores their priority entirely, so that org books every date with no
 *   ladder ranked at all. It therefore chips "Blocks offers" or nothing, never "Blocks
 *   booking". The unread flow takes the same `null`: `canOffer` is read only by surfaces
 *   that gate on `isLoading` first (`useBookingSetupRailVisible`, `useDashboardFirstRun`),
 *   so an optimistic null is never rendered as readiness, whereas a chip that is false for
 *   half the orgs would be rendered as fact.
 *
 * `eligibility` stays unchipped under both flows: it is the per-pair detail behind the same
 * coverage rule `ladder` already gates on, so chipping it too would double-count one gap.
 */
function blockFor(key: BookingSetupStepKey, artistAcceptance: boolean | null): BlockKind {
  switch (key) {
    case "people":
      return artistAcceptance === true ? "offers" : "booking";
    case "ladder":
      return artistAcceptance === true ? "offers" : null;
    case "slots":
      return "filling";
    default:
      // shows/flow/eligibility/timing are all non-blocking (they never chip).
      return null;
  }
}

export function resolveCoverage(inputs: LadderCoverageInputs): CoverageResult {
  const uncoveredPairs: { showId: string; cityId: string }[] = [];
  let hasNullCity = false;
  const seen = new Set<string>();
  const staffed = new Set(inputs.nonEmptyCastIds);
  for (const p of inputs.futurePairs) {
    if (p.cityId === null) { hasNullCity = true; continue; }
    const key = `${p.showId}|${p.cityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const scoped = inputs.showPriorities.filter((r) => r.showId === p.showId && r.cityId === p.cityId);
    const ladder = scoped.length > 0 ? scoped : inputs.cityPriorities.filter((r) => r.cityId === p.cityId);
    if (!ladder.some((r) => r.priority === 1 && staffed.has(r.castId))) uncoveredPairs.push({ showId: p.showId, cityId: p.cityId });
  }
  return { uncoveredPairs, hasNullCity };
}

export function computeBookingSetupStatus(input: BookingSetupStatusInput): BookingSetupStatus {
  const coverage = input.coverage ? resolveCoverage(input.coverage) : undefined;
  const futureCount = input.coverage?.futurePairs.length ?? 0;
  // A blank org (no shows at all, any status) has nothing configured, so the data-driven steps
  // stay outstanding → an honest 0-of-N. Once the org has real shows — even if none are active
  // or it has no upcoming dates — those steps fall back to "nothing left to configure", so an
  // established org between seasons is not dragged back to "setup in progress".
  const done: Record<BookingSetupStepKey, boolean> = {
    shows: input.hasAnyShows,
    flow: input.flowChosen,
    // Unlike the show-driven steps this needs no hasAnyShows guard: a roster is a roster
    // whether or not the org has scheduled anything yet. Counted against the ACTIVE roster
    // so this agrees with what a tier would actually resolve to.
    people: (input.artistCount ?? 0) > 0,
    // Understudy is optional: a main-only show (understudy_slots NULL) is configured, so
    // the gate is a main slot count on every active show, not both counts. showSlots()
    // is the single "configured?" rule shared with compute_show_date_status: a NULL main
    // cap OR both caps effectively zero (main<=0 and understudy<=0) is unconfigured, so a
    // show saved with a single main slot of 0 does not falsely read as done here while its
    // dates can never reach fully_filled.
    slots: input.hasAnyShows && Array.isArray(input.shows)
      ? input.shows.every((s) => showSlots(s) !== null)
      : false,
    // With no upcoming (show, city) pairs there is nothing to cover, so a configured org is
    // done; with future pairs, every one needs a tier-1 cast (and a city, for eligibility).
    ladder: input.hasAnyShows && coverage
      ? futureCount === 0 || coverage.uncoveredPairs.length === 0
      : false,
    eligibility: input.hasAnyShows && coverage
      ? futureCount === 0 || (coverage.uncoveredPairs.length === 0 && !coverage.hasNullCity)
      : false,
    // Provisioning writes all three timing keys with the "off" template, so owning the rows
    // alone is not a decision. Timing counts once the org runs a flow it chose, the same
    // signal `flow` reads; until then the times belong to a flow nobody turned on.
    timing: input.timingChosen && input.flowChosen,
  };
  const steps = STEP_ORDER.map((key) => ({
    key,
    done: done[key],
    block: blockFor(key, input.artistAcceptance),
  }));
  return {
    steps,
    doneCount: steps.filter((s) => s.done).length,
    totalCount: steps.length,
    // Both hard wordings gate this, so a direct-book org's rail stays up for exactly the
    // same gaps as an offers org's. Reading only "offers" here would have let a direct-book
    // org's empty roster count as ready.
    canOffer: steps.every((s) => !HARD_BLOCKS.includes(s.block) || s.done),
    complete: steps.every((s) => s.done),
    // Per-date advisory signal (see the field doc): count of future dates with no city.
    datesWithoutCity: input.coverage?.futurePairs.filter((p) => p.cityId === null).length ?? 0,
    hasAnyDates: (input.dateCount ?? 0) > 0,
  };
}
