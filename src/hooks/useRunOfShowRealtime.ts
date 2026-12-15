import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createInvalidationBatcher } from "@/features/auth/realtimeInvalidations";

const KEYS: unknown[][] = [["run-of-show"]];

type Listener = { event: "*" | "INSERT" | "UPDATE" | "DELETE"; filter?: string };

/**
 * Page-scoped realtime for the open run of show sheet. The module is dark by default, so its
 * tables are not in the global REALTIME_INVALIDATIONS; the editor opts in here, only while the
 * feature is on and a sheet exists.
 *
 * Rows: INSERT and UPDATE are filtered to this sheet. DELETE cannot be filtered on
 * postgres_changes, so it is its own unfiltered listener and RLS limits what a client
 * receives. `run_of_show_row_artists` has no sheet_id column, so it is subscribed unfiltered.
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
    const bySheet = `sheet_id=eq.${sheetId}`;
    const subs: Array<{ table: string; listeners: Listener[] }> = [
      { table: "run_of_show_sheets", listeners: [{ event: "*", filter: `id=eq.${sheetId}` }] },
      {
        table: "run_of_show_rows",
        listeners: [
          { event: "INSERT", filter: bySheet },
          { event: "UPDATE", filter: bySheet },
          { event: "DELETE" },
        ],
      },
      { table: "run_of_show_row_artists", listeners: [{ event: "*" }] },
    ];
    const channels = subs.map(({ table, listeners }) => {
      let channel = client.channel(`rt-run-of-show-${table}-${sheetId}`);
      for (const { event, filter } of listeners) {
        channel = channel.on(
          "postgres_changes",
          { event, schema: "public", table, ...(filter ? { filter } : {}) },
          () => batcher.push(KEYS),
        );
      }
      return channel.subscribe();
    });
    return () => {
      batcher.dispose();
      channels.forEach((ch) => client.removeChannel(ch));
    };
  }, [enabled, sheetId, client, queryClient]);
}
