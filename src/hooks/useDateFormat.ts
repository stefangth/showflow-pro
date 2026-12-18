import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyProfile } from "@/hooks/useMyProfile";
import { fetchOrgDateFormat, setOrgDateFormat } from "@/data/settings";
import { setViewerFormat } from "@/lib/dates";
import { DEFAULT_FORMAT, resolveFormat, type DisplayFormat } from "@/lib/formats";

const orgFormatKey = (orgId: string | undefined) => ["org-date-format", orgId] as const;

/** The workspace's date and time format. Day first, 24 hour until an admin picks. */
export function useOrgDateFormat(): DisplayFormat {
  const { currentOrg } = useAuth();
  const { data } = useQuery({
    queryKey: orgFormatKey(currentOrg?.id),
    queryFn: () => fetchOrgDateFormat(supabase, currentOrg!.id),
    enabled: !!currentOrg?.id,
    staleTime: 5 * 60_000,
  });
  return data ?? DEFAULT_FORMAT;
}

/** Save the workspace format (admins). */
export function useSetOrgDateFormat() {
  const { currentOrg } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (next: DisplayFormat) => setOrgDateFormat(supabase, currentOrg!.id, next),
    onSuccess: () => qc.invalidateQueries({ queryKey: orgFormatKey(currentOrg?.id) }),
  });
}

/** The format a person reads: each of their own choices, else the workspace's. */
export function useMyDateFormat(): DisplayFormat {
  const workspace = useOrgDateFormat();
  const { data: profile } = useMyProfile();
  return resolveFormat(workspace, profile);
}

/**
 * Points the shared formatters in `src/lib/dates.ts` at the viewer's format. Called by
 * the app shell; setting a module value during render is idempotent and lands before
 * the children render, like `useViewerTimeZoneBridge`.
 */
export function useViewerFormatBridge(): DisplayFormat {
  const format = useMyDateFormat();
  setViewerFormat(format);
  return format;
}

/**
 * Pages outside the app shell (share links, the timer window, the sandbox tour) set
 * the formatters to the format they were given: the workspace's for a shared page.
 * Absent means day first, 24 hour.
 */
export function usePageDateFormat(format: DisplayFormat | null | undefined): void {
  setViewerFormat(format ?? DEFAULT_FORMAT);
}
