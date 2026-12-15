import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyArtist } from "@/hooks/useMyArtist";
import { fetchMyBookingStatusOnDate } from "@/data/runOfShow";

/**
 * The viewer's own active booking status on a date, for artists only. Staff do not need it
 * (their access does not depend on a booking), so nothing is fetched for them. Null when the
 * viewer has no booking or the status is still loading.
 */
export function useMyBookingStatusOnDate(showDateId: string | null | undefined): string | null {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("producer");
  const { data: myArtist } = useMyArtist({ enabled: !isStaff });
  const { data } = useQuery({
    queryKey: ["bookings", "my-status-on-date", showDateId, myArtist?.id],
    enabled: !isStaff && !!showDateId && !!myArtist,
    queryFn: () => fetchMyBookingStatusOnDate(supabase, { showDateId: showDateId!, artistId: myArtist!.id }),
  });
  return data ?? null;
}
