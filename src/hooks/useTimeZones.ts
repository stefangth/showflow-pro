import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyProfile } from "@/hooks/useMyProfile";
import { recordDetectedTimeZone } from "@/data/profiles";
import { setViewerTimeZone } from "@/lib/dates";
import { detectedTimeZone, safeZone, zoneForDate, zonesDiffer } from "@/lib/timeZones";

/** The workspace zone: venue times for dates without a city zone, daily send hours. */
export function useOrgTimeZone(): string {
  const { currentOrg } = useAuth();
  return safeZone(currentOrg?.time_zone);
}

/** The zone a person's own moments are shown in: their choice, else this device. */
export function useMyTimeZone(): string {
  const { data: profile } = useMyProfile();
  return safeZone(profile?.time_zone, detectedTimeZone());
}

/** A date's venue zone (city, else workspace) and whether the viewer reads a different clock. */
export function useZoneForDate(
  date: { city?: { time_zone?: string | null } | null } | null | undefined,
): { venueZone: string; viewerZone: string; differs: boolean } {
  const orgZone = useOrgTimeZone();
  const viewerZone = useMyTimeZone();
  const venueZone = zoneForDate(date, orgZone);
  return { venueZone, viewerZone, differs: zonesDiffer(venueZone, viewerZone) };
}

/** Saves the device zone once per change, for server-side times (emails) on Automatic. */
export function useRecordDetectedTimeZone(): void {
  const { user } = useAuth();
  const { data: profile } = useMyProfile();
  const device = detectedTimeZone();
  const stored = profile?.detected_time_zone ?? null;
  const loaded = profile !== undefined;
  useEffect(() => {
    if (!user?.id || !loaded || stored === device) return;
    recordDetectedTimeZone(supabase, user.id, device).catch(() => {
      // Best effort: the next sign-in tries again.
    });
  }, [user?.id, loaded, stored, device]);
}

/**
 * Points the shared personal-time formatters (`formatTimeShort`, `formatTimestampLocal`,
 * `inViewerZone`) at the viewer's zone. Called by the app shell; setting a module value
 * during render is idempotent and lands before the children render.
 */
export function useViewerTimeZoneBridge(): void {
  setViewerTimeZone(useMyTimeZone());
}
