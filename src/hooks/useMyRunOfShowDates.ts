import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyRunOfShowDates } from "@/data/runOfShow";
import { useFeature } from "@/hooks/useEntitlements";
import { useMyArtist } from "@/hooks/useMyArtist";
import { toDateKey } from "@/lib/dates";

/**
 * The signed-in artist's upcoming booked dates that have a run of show with rows, soonest
 * first. Every date in the list is soft booked or confirmed, which is exactly the booked
 * rule useRunOfShowAccess applies, so a date here is one the artist may open. Nothing is
 * fetched while the run_of_show module is off (useFeature is false while entitlements load).
 * Keyed under ['run-of-show'] so the sheet's realtime and every run of show mutation refresh it.
 */
export function useMyRunOfShowDates(opts: { enabled?: boolean } = {}) {
  const featureOn = useFeature("run_of_show");
  const { data: artist } = useMyArtist({ enabled: (opts.enabled ?? true) && featureOn });
  const fromDate = toDateKey(new Date());
  const enabled = (opts.enabled ?? true) && featureOn && !!artist?.id;
  const query = useQuery({
    queryKey: ["run-of-show", "mine", artist?.id, fromDate],
    enabled,
    queryFn: () => fetchMyRunOfShowDates(supabase, { artistId: artist!.id, fromDate }),
  });
  return { ...query, artistId: artist?.id ?? null, enabled };
}
