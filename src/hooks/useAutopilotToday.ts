import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { dfLocale } from "@/lib/dates";
import { dateKeyIn } from "@/lib/timeZones";
import { useOrgTimeZone } from "@/hooks/useTimeZones";
import { computeTierAttention } from "@/lib/bookingCockpit";
import { BOOKING_FLOW_DEFAULTS, hh, type FlowTimes } from "@/lib/bookingFlow";
import { BOOKING_ENGINE_DEFAULTS } from "@/config/app.config";
import { fetchTierAttention } from "@/data/bookings";
import { useBookingFlow, useFlowTimes } from "@/hooks/useBookingFlow";
import {
  fetchAtRiskDateFacts,
  fetchAutopilotFeed,
  fetchBouncedAsks,
  fetchCancelledUntoldDates,
  fetchLapsedOffers,
} from "@/data/autopilot";
import { computeToday, fillingOnTheirOwnCount, needsHumanDateIds, type TodayModel } from "@/lib/autopilot/today";

const DEFAULT_FLOW_TIMES: FlowTimes = {
  windowHours: BOOKING_ENGINE_DEFAULTS.offer_response_window_hours,
  offerDigestHour: BOOKING_ENGINE_DEFAULTS.offer_digest_hour_berlin,
  confirmationDigestHour: BOOKING_ENGINE_DEFAULTS.confirmation_digest_hour_berlin,
};

/** The most recent weekday before `now` (skips Sat/Sun) — the feed's
 *  "since" lookback boundary. A cosmetic cutoff (what shows in the "Done for
 *  you since {{day}}" header and how far back `fetchAutopilotFeed` looks),
 *  not a billing/legal boundary, so plain local calendar-day arithmetic is
 *  fine here unlike the booking engine's own workspace-zone cutoffs. */
function previousBusinessDay(now: Date): Date {
  let d = subDays(now, 1);
  while (d.getDay() === 0 || d.getDay() === 6) {
    d = subDays(d, 1);
  }
  return d;
}

export interface UseAutopilotTodayResult {
  model: TodayModel | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  /** "19:00" — the org's offer digest hour, formatted. */
  askTimeLabel: string;
  /** Weekday the feed's lookback window starts, e.g. "Friday". */
  feedSinceLabel: string;
  refetch: () => void;
}

/**
 * Composes the `src/data/autopilot.ts` reads (+ `fetchTierAttention` from
 * `src/data/bookings.ts`) into a single `TodayModel` via the pure
 * `computeToday` (`src/lib/autopilot/today.ts`). Read-only — no mutations,
 * see `TodayContainer` in `src/components/today/TodayPage.tsx` for those.
 *
 * `fillingOnTheirOwn` and `bookedOvernight` are not among `computeToday`'s
 * derived outputs (its `TodayInput` takes them as bare passthrough numbers),
 * and no Task 3 fetcher supplies them either. Rather than add a new
 * data-access query outside this task's authorized scope, both are
 * approximated from data already fetched here:
 *  - `fillingOnTheirOwn` = dates with an open offer tier, minus the ones
 *    a human has to act on (`fillingOnTheirOwnCount`), so calm "waiting on
 *    answers" dates count as filling on their own. Not a full
 *    season count (that needs a fetcher this task doesn't add).
 *  - `bookedOvernight` = the number of ARTISTS who accepted overnight, summed
 *    per "book" row. It used to count the ROWS, i.e. the dates with an
 *    acceptance, while the copy around it says "N artists": five acceptances
 *    across two dates read as "2 artists". Which artists count depends on the
 *    flow, because the header's wording does: when a yes books on its own the
 *    line says "booked N overnight" and every acceptance counts (`count`); in
 *    Classic it says "N said yes overnight and are waiting on you", so only the
 *    acceptances still `soft_booked` count (`waitingCount`). One the producer
 *    has already booked is not waiting on anyone.
 * `fillingOnTheirOwn` is still an approximation, not an exact figure.
 */
export interface UseAutopilotTodayOptions {
  /**
   * Whether the query should run at all. Defaults to true. The `booking_flow`
   * module gate (see `TodayContainer` in `src/components/today/TodayPage.tsx`)
   * passes its resolved `allow` here so a org without the entitlement never
   * fires these booking-derived reads in the first place — mirroring
   * `ModuleGate`'s "don't mount children whose queries can't be acted on".
   */
  enabled?: boolean;
}

export function useAutopilotToday(options?: UseAutopilotTodayOptions): UseAutopilotTodayResult {
  const enabled = options?.enabled ?? true;
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  // Org-wide "today" (the board, the digest boundary): the workspace zone.
  const orgZone = useOrgTimeZone();
  const flowQ = useBookingFlow();
  const timesQ = useFlowTimes(orgId);
  const flow = flowQ.data ?? BOOKING_FLOW_DEFAULTS;
  const times = timesQ.data ?? DEFAULT_FLOW_TIMES;

  const modelQ = useQuery({
    // Every flow/times value the MODEL is built from belongs in the key: the query
    // is not re-run just because the closure changed, so a value left out here
    // serves a cached model built under the old setting. `offer_delivery` was
    // already listed for `feedAffordance`; `producer_confirmation` decides the
    // board's said-yes-vs-booked wording (`TodayModel.producerConfirmation`) and
    // would otherwise keep the pre-change copy after an admin switches the flow.
    queryKey: [
      "autopilot",
      "today",
      orgId,
      orgZone,
      flow.offer_delivery,
      flow.producer_confirmation,
      times.offerDigestHour,
      times.confirmationDigestHour,
    ],
    enabled: !!orgId && enabled,
    queryFn: async (): Promise<TodayModel> => {
      const now = new Date();
      const today = dateKeyIn(orgZone, now);
      const since = previousBusinessDay(now).toISOString();

      const [tierAttentionRows, cancelledUntold, bounced, feed] = await Promise.all([
        fetchTierAttention(supabase, { orgId, today }),
        fetchCancelledUntoldDates(supabase, { orgId, today }),
        fetchBouncedAsks(supabase, { orgId, today }),
        fetchAutopilotFeed(supabase, { orgId, since }),
      ]);

      // Facts for every card (at risk and waiting); lapsed offers only explain
      // at-risk cards.
      const attentionIds = computeTierAttention(tierAttentionRows, now).map((a) => a.showDateId);
      const atRiskShowDateIds = needsHumanDateIds(tierAttentionRows, now);
      const [atRiskFacts, lapsedOffers] = await Promise.all([
        fetchAtRiskDateFacts(supabase, { orgId, showDateIds: attentionIds }),
        fetchLapsedOffers(supabase, { orgId, showDateIds: atRiskShowDateIds, since, orgZone }),
      ]);

      const fillingOnTheirOwn = fillingOnTheirOwnCount(tierAttentionRows, now);
      const bookedOvernight = feed
        .filter((row) => row.kind === "book")
        .reduce((total, row) => total + (flow.producer_confirmation ? row.waitingCount : row.count), 0);

      return computeToday(
        {
          tierAttention: tierAttentionRows,
          atRiskFacts,
          cancelledUntold,
          bounced,
          feed,
          lapsedOffers,
          flow,
          times,
          fillingOnTheirOwn,
          bookedOvernight,
        },
        now,
        orgZone,
      );
    },
  });

  return {
    model: modelQ.data,
    isLoading: modelQ.isLoading || flowQ.isLoading || timesQ.isLoading,
    isError: modelQ.isError,
    error: modelQ.error,
    askTimeLabel: hh(times.offerDigestHour),
    feedSinceLabel: format(previousBusinessDay(new Date()), "EEEE", { locale: dfLocale() }),
    refetch: () => void modelQ.refetch(),
  };
}
