import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyArtist } from "@/hooks/useMyArtist";
import { fetchMyBookingStatusOnDate } from "@/data/runOfShow";

/**
 * The viewer's own active booking status on a date, for artists only. Staff do not need it
 * (their access does not depend on a booking), so nothing is fetched for them. `status` is
 * null when the viewer has no booking; `isLoading` is true while the artist link or the
 * status is still being fetched, so callers do not treat "not loaded yet" as "no access".
 */
export function useMyBookingStatusOnDate(showDateId: string | null | undefined): {
  status: string | null;
  isLoading: boolean;
  /** The viewer's own artist id, for "your moments"; null for staff and while loading. */
  artistId: string | null;
} {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("producer");
  const { data: myArtist, isLoading: artistLoading } = useMyArtist({ enabled: !isStaff });
  const statusQuery = useQuery({
    queryKey: ["bookings", "my-status-on-date", showDateId, myArtist?.id],
    enabled: !isStaff && !!showDateId && !!myArtist,
    queryFn: () => fetchMyBookingStatusOnDate(supabase, { showDateId: showDateId!, artistId: myArtist!.id }),
  });
  return {
    status: statusQuery.data ?? null,
    isLoading: !isStaff && (artistLoading || statusQuery.isLoading),
    artistId: isStaff ? null : (myArtist?.id ?? null),
  };
}
