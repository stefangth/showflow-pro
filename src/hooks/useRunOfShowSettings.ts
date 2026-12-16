import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import type { Json } from "@/integrations/supabase/types";
import {
  countLiveRunOfShowShareLinks,
  fetchRunOfShowSettings,
  revokeAllRunOfShowShareLinks,
  saveRunOfShowSetting,
} from "@/data/runOfShowSettings";
import {
  RUN_OF_SHOW_SETTINGS_FALLBACK,
  withSettingValue,
  type RunOfShowSettingKey,
  type RunOfShowSettings,
} from "@/lib/runOfShow/settings";

export const runOfShowSettingsKey = (orgId: string | null) => ["run-of-show-settings", orgId] as const;
/** Under the share-links prefix so every share-link refresh also refreshes the count. */
const liveLinkCountKey = (orgId: string | null) => ["run-of-show", "share-links", "org-count", orgId] as const;

/**
 * The active org's run of show settings, normalized. `settings` is the code default while the
 * query loads or when it fails: the database stays the real gate for every switch, so a
 * failed read never opens anything the server would refuse.
 */
export function useRunOfShowSettings(opts: { enabled?: boolean } = {}) {
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const query = useQuery({
    queryKey: runOfShowSettingsKey(orgId),
    enabled: (opts.enabled ?? true) && !!orgId,
    queryFn: () => fetchRunOfShowSettings(supabase, { orgId: orgId! }),
  });
  const settings: RunOfShowSettings = query.data ?? RUN_OF_SHOW_SETTINGS_FALLBACK;
  return { ...query, settings, orgId };
}

/** Saves one setting for the active org. Callers toast their own result. */
export function useSaveRunOfShowSetting() {
  const qc = useQueryClient();
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: (args: { key: RunOfShowSettingKey; value: Json }) => {
      if (!currentOrg) throw new Error("No active organization");
      return saveRunOfShowSetting(supabase, { orgId: currentOrg.id, key: args.key, value: args.value });
    },
    // Write the new value into the cache first: two cards share run_of_show_defaults and each
    // saves the whole object, so the second save must build on the first one's value, not on
    // what it rendered with before the refetch. Rolled back if the save fails.
    onMutate: async (args) => {
      const key = runOfShowSettingsKey(currentOrg?.id ?? null);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<RunOfShowSettings>(key);
      if (previous) qc.setQueryData(key, withSettingValue(previous, args.key, args.value));
      return { key, previous };
    },
    onError: (_e, _args, context) => {
      if (context?.previous) qc.setQueryData(context.key, context.previous);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["run-of-show-settings"] });
      // The change history rail reads ["app-settings", "audit", ...].
      qc.invalidateQueries({ queryKey: ["app-settings"] });
      // Turning share links off revokes every live link in the same transaction.
      qc.invalidateQueries({ queryKey: ["run-of-show", "share-links"] });
    },
  });
}

/** How many share links of the active org are live. Editors only; RLS answers 0 otherwise. */
export function useLiveRunOfShowShareLinkCount(enabled: boolean) {
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  return useQuery({
    queryKey: liveLinkCountKey(orgId),
    enabled: enabled && !!orgId,
    queryFn: () => countLiveRunOfShowShareLinks(supabase, { orgId: orgId! }),
  });
}

/** Revokes every live share link of the active org. Resolves to the number revoked. */
export function useRevokeAllRunOfShowShareLinks() {
  const qc = useQueryClient();
  const { currentOrg } = useAuth();
  return useMutation({
    mutationFn: () => {
      if (!currentOrg) throw new Error("No active organization");
      return revokeAllRunOfShowShareLinks(supabase, { orgId: currentOrg.id });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["run-of-show", "share-links"] });
    },
  });
}
