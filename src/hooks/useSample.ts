import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useRuntimeLang } from "@/features/i18n/useRuntimeLang";
import { ROUTES } from "@/config/app.config";
import { fetchSampleAvailable, fetchSampleInfo, leaveSample, openSample } from "@/data/sample";
import { useOrgKind } from "@/hooks/useOrgKind";
import { isSampleOrg, realOrgs, SAMPLE_RETURN_KEY } from "@/lib/sample";

/** Enter the shared sample workspace from the current org, remembering where to come back to. */
export function useOpenSample() {
  const { currentOrg, refreshOrgs, switchOrg } = useAuth();
  const lang = useRuntimeLang();
  const navigate = useNavigate();
  return useMutation({
    // `fromOrgId` lets the left state reopen from the stored return org, since there the
    // current org is the sample itself. A sample is never a valid origin and never parked.
    mutationFn: async (fromOrgId?: string) => {
      const from = fromOrgId ?? (isSampleOrg(currentOrg) ? undefined : currentOrg?.id);
      if (!from) throw new Error("No active organization");
      const id = await openSample(supabase, { fromOrgId: from, lang: lang === "de" ? "de" : "en" });
      localStorage.setItem(SAMPLE_RETURN_KEY, from);
      await refreshOrgs();
      await switchOrg(id);
      navigate(ROUTES.DASHBOARD);
      return id;
    },
  });
}

/** Leave the sample workspace and go back to the org the user came from (or the first real one). */
export function useLeaveSample() {
  const { orgs, refreshOrgs, switchOrg, setViewAsUser } = useAuth();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => {
      await leaveSample(supabase);
      setViewAsUser(null);
      const fresh = await refreshOrgs();
      const pool = fresh.length > 0 ? fresh : orgs;
      const stored = localStorage.getItem(SAMPLE_RETURN_KEY);
      const target = (stored && pool.find((o) => o.id === stored && !isSampleOrg(o)))
        ?? realOrgs(pool)[0];
      if (target) await switchOrg(target.id);
      localStorage.removeItem(SAMPLE_RETURN_KEY);
      navigate(ROUTES.GET_RUNNING);
    },
  });
}

/** Facts about the sample workspace being viewed. Disabled outside a sample org. */
export function useSampleInfo() {
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  return useQuery({
    queryKey: ["sample", "info", orgId],
    queryFn: () => fetchSampleInfo(supabase, { orgId: orgId! }),
    enabled: !!orgId && isSampleOrg(currentOrg),
  });
}

/**
 * Whether the sample entry card should show: a seeded sample exists for this workspace type
 * and language. Until sample-ops has run (a fresh deploy) there is none, and opening would only fail.
 */
export function useSampleAvailable(enabled: boolean) {
  const kind = useOrgKind();
  const lang = useRuntimeLang() === "de" ? "de" : "en";
  return useQuery({
    queryKey: ["sample", "available", kind, lang],
    queryFn: () => fetchSampleAvailable(supabase, { kind, lang }),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}
