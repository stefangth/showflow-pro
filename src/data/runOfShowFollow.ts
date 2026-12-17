import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { LiveStateName, RunOfShowLiveState } from "@/lib/runOfShow/live";

/**
 * The narrowed live read for follow views (B2 Decision 8): run_of_show_follow_state from
 * 20261217120000_run_of_show_follow.sql. Admins, producers and booked artists (artist access on)
 * may call it. It carries no caller, run, step sequence or keep_times, so those map to null, 0
 * and false. Artists have no realtime on run_of_show_live; they poll this.
 */

/**
 * run_of_show_follow_state is not in the generated types until the migration merges. This cast
 * covers exactly that call; delete it (and call client.rpc directly) at the next types regen.
 */
interface PendingFollowClient {
  rpc(
    fn: "run_of_show_follow_state",
    args: { p_sheet: string },
  ): PromiseLike<{ data: unknown; error: Error | null }>;
}

/** The twelve keys the RPC returns. Never-live sheet: updated_at, last_activity_at, session null. */
interface FollowStateJson {
  sheet_id: string;
  state: LiveStateName;
  current_row_id: string | null;
  current_started_at: string | null;
  paused_at: string | null;
  paused_seconds: number | null;
  show_started_at: string | null;
  planned_start_at: string | null;
  ended_at: string | null;
  session: number | null;
  last_activity_at: string | null;
  updated_at: string | null;
}

interface FollowResultJson {
  state: FollowStateJson;
  server_now: string;
}

function toSession(n: number | null): 1 | 2 | 3 | null {
  return n === 1 || n === 2 || n === 3 ? n : null;
}

/** The sheet's live state as of the server clock, and that clock. */
export async function fetchRunOfShowFollowState(
  client: SupabaseClient<Database>,
  sheetId: string,
): Promise<{ state: RunOfShowLiveState; serverNow: string }> {
  const { data, error } = await (client as unknown as PendingFollowClient).rpc("run_of_show_follow_state", {
    p_sheet: sheetId,
  });
  if (error) throw error;
  const r = data as FollowResultJson;
  const j = r.state;
  return {
    serverNow: r.server_now,
    state: {
      sheetId: j.sheet_id,
      state: j.state,
      currentRowId: j.current_row_id,
      currentStartedAt: j.current_started_at,
      pausedAt: j.paused_at,
      pausedSeconds: j.paused_seconds ?? 0,
      showStartedAt: j.show_started_at,
      plannedStartAt: j.planned_start_at,
      endedAt: j.ended_at,
      callerUserId: null,
      stepSeq: 0,
      keepTimes: false,
      runId: null,
      session: toSession(j.session),
      lastActivityAt: j.last_activity_at,
      updatedAt: j.updated_at,
      callerName: null,
    },
  };
}
