import { useEffect, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { useCan, useResolvedCapabilities } from "@/hooks/useCapabilities";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useOrgKind } from "@/hooks/useOrgKind";
import { useRailDismissed } from "@/components/setup/useRailDismissed";
import { useOrgTimeZone } from "@/hooks/useTimeZones";
import { dateKeyIn } from "@/lib/timeZones";
import { composeQuickStart, type QuickStartModel } from "@/lib/getRunning/quickStart";
import { createMainCast, fetchCastAutoFlags, fetchQuickStartInput, setEveryoneManual } from "@/data/quickStart";

export function useQuickStart(): {
  model: QuickStartModel | null;
  visible: boolean;
  isLoading: boolean;
  dismiss: () => void;
} {
  const { currentOrg, hasRole } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const kind = useOrgKind();
  // Org-wide "today": the workspace calendar day.
  const orgZone = useOrgTimeZone();
  const today = dateKeyIn(orgZone, new Date());

  const canProductions = useCan("manage_productions");
  const canDates = useCan("manage_show_dates");
  const canCasts = useCan("manage_casts");
  const canOffers = useCan("run_offer_engine");
  const { isLoading: capsLoading } = useResolvedCapabilities();
  const { features, isLoading: entitlementsLoading } = useEntitlements();
  const [dismissed, dismiss] = useRailDismissed("quick-start", orgId);
  // Per browser and org: did this viewer ever get the card while nothing was asked yet?
  // Only then is "First ask sent" news. An org that had already asked before the quick
  // start shipped (or before this browser looked) never gets the sent card at all. Same
  // localStorage store as the dismissal, under its own namespace.
  const [seenUnsent, markSeenUnsent] = useRailDismissed("quickStartSeenUnsent", orgId);

  const isAdmin = hasRole("admin");
  const isProducer = hasRole("producer");
  const roleOk = isAdmin || (isProducer && canProductions && canDates && canCasts && canOffers);
  // useCan falls back to registry defaults while capabilities load; wait for the real grants.
  const capsPending = !isAdmin && capsLoading;
  const eligible = !!orgId && roleOk && !capsPending && !entitlementsLoading && features.has("booking_flow") && !currentOrg?.is_demo;

  const q = useQuery({
    queryKey: ["quick-start", orgId, today],
    queryFn: () => fetchQuickStartInput(supabase, { orgId: orgId!, kind, today }),
    enabled: eligible,
    staleTime: 30_000,
  });

  const model = useMemo(() => (q.data ? composeQuickStart(q.data, today) : null), [q.data, today]);
  const sendDone = model?.steps.find((s) => s.key === "send")?.done ?? false;
  const showsUnsent = eligible && model !== null && !sendDone;
  useEffect(() => {
    if (showsUnsent && !seenUnsent) markSeenUnsent();
  }, [showsUnsent, seenUnsent, markSeenUnsent]);
  const visible = eligible && model !== null && (!sendDone || (seenUnsent && !dismissed));

  return { model, visible, isLoading: entitlementsLoading || capsPending || (eligible && q.isLoading), dismiss };
}

export function useCastAutoFlags() {
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  return useQuery({
    queryKey: ["casts", "auto", orgId],
    queryFn: () => fetchCastAutoFlags(supabase, { orgId: orgId! }),
    enabled: !!orgId,
  });
}

/** The board is composed from several reads (no single key), so refresh each domain it reads. */
const REFRESH_KEYS = [
  "quick-start", // this card
  "casts", // cast lists and auto flags (LadderPanelBody, EligibilityPanelBody)
  "cast-members-counts", // member counts on the ladder/eligibility panels
  "cast-city-priority", // ladder rows
  "eligibility", // ladder-coverage in useBookingSetup
  "eligible-artists", // eligibility panel
  "skills", // skill gaps depend on who is eligible (useSkillGaps)
];

function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all(REFRESH_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] })));
}

export function useCreateMainCast() {
  const { currentOrg } = useAuth();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (v: { name: string; artistIds: string[] }) =>
      createMainCast(supabase, { orgId: currentOrg!.id, ...v }),
    onSuccess: refresh,
  });
}

export function useSetEveryoneManual() {
  const { currentOrg } = useAuth();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => setEveryoneManual(supabase, { orgId: currentOrg!.id }),
    onSuccess: refresh,
  });
}
