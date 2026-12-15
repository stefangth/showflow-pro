import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createInvalidationBatcher } from "@/features/auth/realtimeInvalidations";

const KEYS: unknown[][] = [["run-of-show"]];

/**
 * Page-scoped realtime for the open run of show sheet. The module is dark by default, so its
 * tables are not in the global REALTIME_INVALIDATIONS; the editor opts in here, only while the
 * feature is on and a sheet exists.
 *
 * One listener, on this sheet's own row, filtered by id. Every row and artist-link insert,
 * update and delete (and every column change) bumps the sheet's updated_at through the
 * trg_touch_sheet triggers (20261215132624_run_of_show_schema.sql), so the sheet UPDATE event
 * covers all of them. We deliberately do not listen to run_of_show_rows or
 * run_of_show_row_artists: their DELETE events cannot be filtered, and Realtime does not apply
 * RLS to DELETE events, so an unfiltered listener would receive row ids from other
 * organisations and refetch on every delete platform-wide.
 */
export function useRunOfShowRealtime(
  sheetId: string | null,
  enabled: boolean,
  client: Pick<typeof supabase, "channel" | "removeChannel"> = supabase,
): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!enabled || !sheetId) return;
    const batcher = createInvalidationBatcher((key) => {
      void queryClient.invalidateQueries({ queryKey: key });
    });
    const channel = client
      .channel(`rt-run-of-show-sheet-${sheetId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "run_of_show_sheets", filter: `id=eq.${sheetId}` },
        () => batcher.push(KEYS),
      )
      .subscribe();
    return () => {
      batcher.dispose();
      void client.removeChannel(channel);
    };
  }, [enabled, sheetId, client, queryClient]);
}
