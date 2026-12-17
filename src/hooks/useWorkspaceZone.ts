import { useMyTimeZone, useOrgTimeZone } from "@/hooks/useTimeZones";
import { DEFAULT_TIME_ZONE, detectedTimeZone } from "@/lib/timeZones";

/**
 * `useOrgTimeZone()` for presentational components that also render without an
 * AuthProvider (platform defaults, and component tests that mount them bare or with a
 * partial `useAuth` mock). The app shell always provides auth, so in the product this is
 * exactly the workspace zone; without it, the default zone (Berlin), which is what these
 * surfaces showed before workspace zones existed.
 *
 * `useAuth` calls `useContext` before it can throw, so the hook order is the same on
 * every render whichever branch runs.
 */
export function useWorkspaceZone(): string {
  try {
    return useOrgTimeZone();
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** `useMyTimeZone()` with the same fallback: this device's zone when there is no AuthProvider. */
export function useViewerZone(): string {
  try {
    return useMyTimeZone();
  } catch {
    return detectedTimeZone();
  }
}
