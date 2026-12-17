import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchMyRunOfShowDates } from "@/data/runOfShow";
import { useFeature } from "@/hooks/useEntitlements";
import { useMyArtist } from "@/hooks/useMyArtist";
import { useRunOfShowSettings } from "@/hooks/useRunOfShowSettings";
import { useWorkspaceZone } from "@/hooks/useWorkspaceZone";
import { dateKeyIn } from "@/lib/timeZones";

/**
 * The signed-in artist's upcoming booked dates that have a run of show with rows, soonest
 * first. Every date in the list is soft booked or confirmed, which is exactly the booked
 * rule useRunOfShowAccess applies, so a date here is one the artist may open. Nothing is
 * fetched while the run_of_show module is off (useFeature is false while entitlements load), nor
 * while the org has switched artist access off in Settings (RLS would answer nothing anyway;
 * this keeps the dashboard card and the Availability link from flashing in and out).
 * Keyed under ['bookings']: the list is driven by the artist's bookings, so accepting, declining
 * or a cancel (and the global bookings realtime) refresh it. Sheet edits by staff show on the
 * next refetch (mount or window focus); surfaces that show one sheet live add their own refresh.
 */
export function useMyRunOfShowDates(opts: { enabled?: boolean } = {}) {
  const featureOn = useFeature("run_of_show");
  const wanted = (opts.enabled ?? true) && featureOn;
  const { settings, isLoading: settingsLoading } = useRunOfShowSettings({ enabled: wanted });
  const artistAccess = settings.artistAccess;
  const { data: artist } = useMyArtist({ enabled: wanted && artistAccess });
  // The workspace day, so "upcoming" agrees with the server's org-wide reads. (A date in a
  // city with its own zone would need that zone here; the fetch does not return it yet.)
  const orgZone = useWorkspaceZone();
  const fromDate = dateKeyIn(orgZone, new Date());
  const enabled = wanted && !settingsLoading && artistAccess && !!artist?.id;
  const query = useQuery({
    queryKey: ["bookings", "run-of-show-mine", artist?.id, fromDate],
    enabled,
    queryFn: () => fetchMyRunOfShowDates(supabase, { artistId: artist!.id, fromDate }),
  });
  return { ...query, artistId: artist?.id ?? null, enabled };
}
