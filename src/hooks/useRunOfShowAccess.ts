import { useAuth } from "@/features/auth/AuthContext";
import { useCan, useResolvedCapabilities } from "@/hooks/useCapabilities";
import { useEntitlements, useFeature } from "@/hooks/useEntitlements";
import { useRunOfShowSettings } from "@/hooks/useRunOfShowSettings";

const BOOKED = new Set(["soft_booked", "confirmed"]);

/**
 * Who may open the run of show for a date. RLS is the real gate; this only decides what the
 * UI offers. `myBookingStatus` is the viewer's own booking status on the date (null if none).
 *
 * `pending` covers the entitlements and, for a Production Team member, the capabilities: while
 * those load, useCan answers with the registry default (on), so a producer without the right
 * would briefly get the editor. Callers show a loading state until `pending` is false.
 *
 * A booked artist also needs the org's "Artists can read" switch (Settings > Modules > Run of
 * show, `run_of_show_artist_access`); while that setting loads they are pending too.
 */
export function useRunOfShowAccess(
  myBookingStatus: string | null,
): { canView: boolean; canEdit: boolean; pending: boolean } {
  const { hasRole } = useAuth();
  const featureOn = useFeature("run_of_show");
  const { isLoading: entitlementsLoading } = useEntitlements();
  const { isLoading: capabilitiesLoading } = useResolvedCapabilities();
  const canEditRight = useCan("edit_run_of_show");
  const isAdmin = hasRole("admin");
  const isStaff = isAdmin || hasRole("producer");
  const booked = myBookingStatus !== null && BOOKED.has(myBookingStatus);
  const readsAsArtist = !isStaff && booked && featureOn;
  const { settings, isLoading: settingsLoading } = useRunOfShowSettings({ enabled: readsAsArtist });
  return {
    canView: featureOn && (isStaff || (booked && settings.artistAccess)),
    canEdit: featureOn && isStaff && canEditRight,
    // Admins never depend on the capability, so only a producer waits for it.
    pending:
      entitlementsLoading ||
      (isStaff && !isAdmin && capabilitiesLoading) ||
      (readsAsArtist && settingsLoading),
  };
}
