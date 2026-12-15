import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createInvalidationBatcher } from "@/features/auth/realtimeInvalidations";

const KEYS: unknown[][] = [["run-of-show"]];

/**
 * Page-scoped realtime for the open run of show sheet. The module is dark by default, so its
 * tables are not in the global REALTIME_INVALIDATIONS; the editor opts in here, only while the
 * feature is on and a sheet exists. `run_of_show_row_artists` has no sheet_id column, so it is
 * subscribed unfiltered and RLS limits what a client receives.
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
    const subs: Array<{ table: string; filter?: string }> = [
      { table: "run_of_show_sheets", filter: `id=eq.${sheetId}` },
      // DELETE events cannot be filtered on postgres_changes, so rows are subscribed unfiltered and RLS limits delivery.
      { table: "run_of_show_rows" },
      { table: "run_of_show_row_artists" },
    ];
    const channels = subs.map(({ table, filter }) =>
      client
        .channel(`rt-run-of-show-${table}-${sheetId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table, ...(filter ? { filter } : {}) },
          () => batcher.push(KEYS),
        )
        .subscribe(),
    );
    return () => {
      batcher.dispose();
      channels.forEach((ch) => client.removeChannel(ch));
    };
  }, [enabled, sheetId, client, queryClient]);
}
