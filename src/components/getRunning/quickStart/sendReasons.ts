import { ROUTES } from "@/config/app.config";
import type { DryRunResult } from "@/data/bookings";

/**
 * `open-offer-tier` explains itself in fixed English sentences (its `benignExit` messages and
 * its 409 refusals). Shown raw they read in the wrong language and with the wrong nouns for a
 * staffing org, so the quick start maps the ones it knows to its own copy
 * (`quickStart:send.reason.*`) and only falls back to the raw text for anything new.
 *
 * The patterns mirror the strings in supabase/functions/open-offer-tier/index.ts. A sentence
 * changed there simply stops matching and shows raw, which is degraded but never false.
 */
export type SendReasonKey =
  | "flowOff"
  | "directBooking"
  | "noTime"
  | "noCity"
  | "noParts"
  | "nobodyRanked"
  | "emptyCast"
  | "noActive"
  | "allExcluded";

const RULES: readonly (readonly [RegExp, SendReasonKey])[] = [
  [/^Booking flow is off/, "flowOff"],
  [/^Direct booking mode/, "directBooking"],
  [/has no times yet/, "noTime"],
  [/has no city yet/, "noCity"],
  [/has no casting breakdown yet/, "noParts"],
  [/^No casts configured at tier \d+ for this city$/, "nobodyRanked"],
  [/^No eligible casts for this tier$/, "nobodyRanked"],
  [/^No artists in eligible casts$/, "emptyCast"],
  [/^No active artists in eligible casts$/, "noActive"],
  [/^All eligible artists already have offers/, "allExcluded"],
];

export function sendReasonKey(message: string | null | undefined): SendReasonKey | null {
  if (!message) return null;
  return RULES.find(([re]) => re.test(message))?.[1] ?? null;
}

/** Where a fix for "nobody can be asked" lives. */
export type FixKind = "ranking" | "skills" | "available" | "flow";

export const FIX_LINKS: Record<FixKind, string> = {
  ranking: `${ROUTES.SETTINGS}?tab=casts-coverage`,
  skills: `${ROUTES.SETTINGS}?tab=skills`,
  available: ROUTES.ARTISTS,
  flow: `${ROUTES.SETTINGS}?tab=booking`,
};

/** A reason that names its own fix. `null` means the reason has no fix the quick start can
 *  point at (the date or the production itself is incomplete; earlier steps cover those). */
const REASON_FIX: Record<Exclude<SendReasonKey, "allExcluded">, FixKind | null> = {
  flowOff: "flow",
  directBooking: "flow",
  noTime: null,
  noCity: null,
  noParts: null,
  nobodyRanked: "ranking",
  emptyCast: "ranking",
  noActive: "available",
};

/** Exclusion buckets that have a fix, in tie-break order. `alreadyBooked` has none. */
const EXCLUSION_FIX: readonly (readonly [keyof DryRunResult["excluded"], FixKind])[] = [
  ["notEligible", "ranking"],
  ["missingSkills", "skills"],
  ["blocked", "available"],
  ["inactive", "available"],
];

/** The fix for the largest exclusion bucket, or null when nobody was excluded for a reason
 *  that has one. */
export function dominantFix(excluded: DryRunResult["excluded"] | undefined): FixKind | null {
  if (!excluded) return null;
  let best: FixKind | null = null;
  let max = 0;
  for (const [field, fix] of EXCLUSION_FIX) {
    if (excluded[field] > max) {
      max = excluded[field];
      best = fix;
    }
  }
  return best;
}

/** The fix to offer: the reason's own when it names one, else the dominant exclusion, else
 *  the ranking (with nobody excluded and no known reason, an empty first rank is the cause). */
export function fixFor(reason: SendReasonKey | null, excluded: DryRunResult["excluded"] | undefined): FixKind | null {
  if (reason && reason !== "allExcluded") return REASON_FIX[reason];
  return dominantFix(excluded) ?? (reason ? null : "ranking");
}
