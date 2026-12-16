import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyRunOfShowDates } from "@/data/runOfShow";
import { useFeature } from "@/hooks/useEntitlements";
import { useMyArtist } from "@/hooks/useMyArtist";
import { berlinDateKey } from "@/lib/dates";

/**
 * The signed-in artist's upcoming booked dates that have a run of show with rows, soonest
 * first. Every date in the list is soft booked or confirmed, which is exactly the booked
 * rule useRunOfShowAccess applies, so a date here is one the artist may open. Nothing is
 * fetched while the run_of_show module is off (useFeature is false while entitlements load).
 * Keyed under ['bookings']: the list is driven by the artist's bookings, so accepting, declining
 * or a cancel (and the global bookings realtime) refresh it. Sheet edits by staff show on the
 * next refetch (mount or window focus); surfaces that show one sheet live add their own refresh.
 */
export function useMyRunOfShowDates(opts: { enabled?: boolean } = {}) {
  const featureOn = useFeature("run_of_show");
  const { data: artist } = useMyArtist({ enabled: (opts.enabled ?? true) && featureOn });
  // Berlin day, like the booking engine, so "upcoming" agrees with the server everywhere.
  const fromDate = berlinDateKey(new Date());
  const enabled = (opts.enabled ?? true) && featureOn && !!artist?.id;
  const query = useQuery({
    queryKey: ["bookings", "run-of-show-mine", artist?.id, fromDate],
    enabled,
    queryFn: () => fetchMyRunOfShowDates(supabase, { artistId: artist!.id, fromDate }),
  });
  return { ...query, artistId: artist?.id ?? null, enabled };
}
