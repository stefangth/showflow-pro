import { useAuth } from "@/features/auth/AuthContext";
import { useCan } from "@/hooks/useCapabilities";
import { useEntitlements, useFeature } from "@/hooks/useEntitlements";

const BOOKED = new Set(["soft_booked", "confirmed"]);

/**
 * Who may open the run of show for a date. RLS is the real gate; this only decides what the
 * UI offers. `myBookingStatus` is the viewer's own booking status on the date (null if none).
 */
export function useRunOfShowAccess(
  _showDate: { id: string },
  myBookingStatus: string | null,
): { canView: boolean; canEdit: boolean; pending: boolean } {
  const { hasRole } = useAuth();
  const featureOn = useFeature("run_of_show");
  const { isLoading } = useEntitlements();
  const canEditRight = useCan("edit_run_of_show");
  const isStaff = hasRole("admin") || hasRole("producer");
  const booked = myBookingStatus !== null && BOOKED.has(myBookingStatus);
  return {
    canView: featureOn && (isStaff || booked),
    canEdit: featureOn && isStaff && canEditRight,
    pending: isLoading,
  };
}
