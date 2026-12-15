import type { Lang } from "@/i18n/config";
import { useCallback, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useRuntimeLang } from "@/features/i18n/useRuntimeLang";
import {
  createDemoOrg,
  createSandboxLink,
  fetchCapturedSends,
  fetchDemoState,
  fetchSandboxLinks,
  resetDemoOrg,
  revokeSandboxLink,
  runCue,
  updateDemoState,
  wipeDemoOrg,
  type DemoStateRow,
} from "@/data/demo";

/** The demo org's captured-send outbox (diverted emails/PDFs), newest-first. */
export function useCapturedSends(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["demo", "outbox", orgId],
    queryFn: () => fetchCapturedSends(supabase, orgId!),
    enabled: !!orgId,
  });
}

/** A reset/wipe/reseed rewrites everything a demo org shows (bookings, shows,
 *  artists, hire orders, ...), so unlike the single-domain invalidation rule
 *  elsewhere, these mutations deliberately bust the entire query cache rather
 *  than one prefix. */
function invalidateEverything(qc: QueryClient) {
  qc.invalidateQueries();
}

/** Follow-up refetch after a Reset. The reseed's realtime events (about 400 of them)
 *  arrive 1 to 2 seconds after the call returns, and each one restarts any refetch of
 *  the same keys; this one lands after they have settled. */
export const DEMO_RESET_REFETCH_MS = 3000;

/** Follow-up refetches after the fill cue (see useRunCue). */
export const DEMO_FILL_REFETCH_MS = [2000, 6000] as const;

/** Schedule cache invalidations for later, and drop any still pending on unmount.
 *  `keys: null` invalidates the whole cache. */
function useDelayedInvalidate(qc: QueryClient) {
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);
  return useCallback(
    (keys: QueryKey[] | null, delays: readonly number[]) => {
      for (const ms of delays) {
        const id = setTimeout(() => {
          timers.current.delete(id);
          if (keys === null) void qc.invalidateQueries();
          else keys.forEach((queryKey) => void qc.invalidateQueries({ queryKey }));
        }, ms);
        timers.current.add(id);
      }
    },
    [qc],
  );
}

/** Reseeds in the language the app is showing, unless the caller names one. */
export function useResetDemo() {
  const qc = useQueryClient();
  const later = useDelayedInvalidate(qc);
  const lang = useRuntimeLang();
  return useMutation({
    mutationFn: (args: { orgId: string; volume: "small" | "full"; resetState?: boolean; lang?: Lang }) =>
      resetDemoOrg(supabase, { lang, ...args }),
    onSuccess: () => {
      invalidateEverything(qc);
      // Backstop: if the reseed's realtime burst kept restarting the refetch above, this
      // one runs once it is over, so the board cannot keep showing the old season.
      later(null, [DEMO_RESET_REFETCH_MS]);
    },
  });
}

export function useWipeDemoOrg() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { orgId: string }) => wipeDemoOrg(supabase, args),
    onSuccess: () => invalidateEverything(qc),
  });
}

export function useCreateDemoOrg() {
  const qc = useQueryClient();
  const lang = useRuntimeLang();
  return useMutation({
    mutationFn: (args: { name: string; slug: string; adminEmail: string; appOrigin: string; volume: "small" | "full" }) =>
      createDemoOrg(supabase, { lang, ...args }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["platform"] }),
  });
}

/** A demo org's simulation state (volume, prospect label, sim clock, current scene/script). */
export function useDemoState(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["demo", "state", orgId],
    queryFn: () => fetchDemoState(supabase, orgId!),
    enabled: !!orgId,
  });
}

export function useUpdateDemoState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { orgId: string; patch: Partial<Pick<DemoStateRow, "volume" | "prospect_label" | "sim_now" | "current_scene_id" | "script_id">> }) =>
      updateDemoState(supabase, args),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["demo", "state"] }),
    // Surface a failure so a scene/clock/label change that silently fails mid-demo
    // (RLS, transient error) isn't mistaken for "the click did nothing".
    onError: (e: Error) => toast.error(e.message),
  });
}

/** Fires a scripted demo cue. Cues mutate domain data (bookings, offers, ...), so
 *  like reset/wipe this deliberately busts the entire query cache. */
export function useRunCue() {
  const qc = useQueryClient();
  const later = useDelayedInvalidate(qc);
  return useMutation({
    mutationFn: (args: { orgId: string; cueId: string; lang: Lang }) => runCue(supabase, args),
    onSuccess: (result, args) => {
      invalidateEverything(qc);
      // fill_date's drafts land after the cue returns (dispatch_hire_order_drafts trigger,
      // then generate-hire-orders over pg_net), and only a realtime event would show them.
      // A missed event must not decide what a prospect sees, so refetch Today twice more.
      if (args.cueId === "fill_date" && result.affected > 0) {
        later([["autopilot"], ["hire-orders"]], DEMO_FILL_REFETCH_MS);
      }
    },
    // The error toast is deliberately owned by the caller (DemoScriptRail), not here: it
    // must be suppressed for a cue that settles after a reseed already wiped its data, and
    // only the rail tracks that reseed generation. See DemoScriptRail's handleCue onError.
  });
}

/** A demo org's sandbox links (leave-behind read-only URLs), newest-first. */
export function useSandboxLinks(orgId: string | undefined) {
  return useQuery({
    queryKey: ["demo", "sandbox-links", orgId],
    queryFn: () => fetchSandboxLinks(supabase, orgId as string),
    enabled: !!orgId,
  });
}

export function useCreateSandboxLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orgId: string) => createSandboxLink(supabase, orgId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["demo", "sandbox-links"] }),
  });
}

export function useRevokeSandboxLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { orgId: string; token: string }) => revokeSandboxLink(supabase, args),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["demo", "sandbox-links"] }),
  });
}
