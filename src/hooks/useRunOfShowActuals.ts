import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { fetchRunOfShowLiveState, fetchRunOfShowRunLog } from "@/data/runOfShowLive";
import { groupRuns, type ActualRun } from "@/lib/runOfShow/actuals";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
import { liveLogPrefix } from "./useRunOfShowLive";

/** Inside B1's live-log prefix, so the realtime invalidation when a run ends refreshes it. */
export const runOfShowActualsKey = (sheetId: string | null) => [...liveLogPrefix(sheetId), "all"] as const;
/** Also inside the prefix: when a run ends its planned start and caller must refresh with the log. */
export const runOfShowActualsLatestKey = (sheetId: string | null) =>
  [...liveLogPrefix(sheetId), "latest"] as const;

const NO_ENTRIES: never[] = [];

/**
 * The kept runs of a sheet for the Actual vs plan view, plus the latest live state (planned start
 * and caller of the latest run). Nothing is queried unless `enabled` (admins and producers only, and the sheet neither live nor paused;
 * the log's RLS refuses everyone else anyway).
 */
export function useRunOfShowActuals(
  a: { sheetId: string | null; enabled: boolean; running: boolean; showDate: string; zone: string },
  client: SupabaseClient<Database> = supabase,
): { runs: ActualRun[]; latest: RunOfShowLiveState | null; isLoading: boolean; isError: boolean } {
  // Not while the sheet is live or paused: every Next press would re-read the log, and the view
  // is unavailable then anyway. It loads when the run ends.
  const on = a.enabled && !a.running && !!a.sheetId;
  const log = useQuery({
    queryKey: runOfShowActualsKey(a.sheetId),
    queryFn: () => fetchRunOfShowRunLog(client, a.sheetId as string),
    enabled: on,
  });
  const latest = useQuery({
    queryKey: runOfShowActualsLatestKey(a.sheetId),
    queryFn: async () => (await fetchRunOfShowLiveState(client, a.sheetId as string)).state,
    enabled: on,
  });
  const entries = log.data ?? NO_ENTRIES;
  const runs = useMemo(
    () => groupRuns(entries, { showDate: a.showDate, zone: a.zone }),
    [entries, a.showDate, a.zone],
  );
  return {
    runs,
    latest: latest.data ?? null,
    isLoading: on && (log.isLoading || latest.isLoading),
    isError: log.isError || latest.isError,
  };
}
