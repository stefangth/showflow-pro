// The run_of_show_live row as run-of-show-view reads it, and its mapping onto the
// mirrored live math (_shared/runOfShow/live.ts). The throttle uses it to tell a live
// sheet from an idle one; the public live block (B2 Task 4) reads the same row.
//
// Only these columns are read: never caller_user_id, step_seq, keep_times or run_id,
// so none of them can reach a snapshot by accident.
import type { RunOfShowLiveState } from "../_shared/runOfShow/live.ts";

export const LIVE_ROW_COLUMNS =
  "state, current_row_id, current_started_at, paused_at, paused_seconds, show_started_at, planned_start_at, ended_at, last_activity_at, updated_at";

export interface LiveDbRow {
  state: string;
  current_row_id: string | null;
  current_started_at: string | null;
  paused_at: string | null;
  paused_seconds: number;
  show_started_at: string | null;
  planned_start_at: string | null;
  ended_at: string | null;
  last_activity_at: string | null;
  updated_at: string | null;
}

const STATES = new Set(["idle", "live", "paused", "ended"]);

/**
 * The live math's state for a read row; a missing row (a sheet that never went live) is
 * the idle default. Fields the view never reads (caller, step sequence, keep times, run,
 * session) take their neutral defaults: nothing derived here may expose them.
 */
export function liveStateFromRow(row: LiveDbRow | null, sheetId: string): RunOfShowLiveState {
  return {
    sheetId,
    state: row && STATES.has(row.state) ? row.state as RunOfShowLiveState["state"] : "idle",
    currentRowId: row?.current_row_id ?? null,
    currentStartedAt: row?.current_started_at ?? null,
    pausedAt: row?.paused_at ?? null,
    pausedSeconds: row?.paused_seconds ?? 0,
    showStartedAt: row?.show_started_at ?? null,
    plannedStartAt: row?.planned_start_at ?? null,
    endedAt: row?.ended_at ?? null,
    callerUserId: null,
    stepSeq: 0,
    keepTimes: false,
    runId: null,
    session: null,
    updatedAt: row?.updated_at ?? null,
    lastActivityAt: row?.last_activity_at ?? null,
    callerName: null,
  };
}

/**
 * run_of_show_live (B1, 20261217010000) is not in the generated types yet. Narrow local
 * cast; delete it at the next `supabase gen types` regeneration.
 */
type LiveRowClient = {
  from: (table: "run_of_show_live") => {
    select: (columns: string) => {
      eq: (column: "sheet_id", value: string) => {
        eq: (column: "org_id", value: string) => {
          maybeSingle: () => PromiseLike<{ data: unknown; error: { message: string } | null }>;
        };
      };
    };
  };
};

/** The sheet's live row, scoped to its org; `row` is null when the sheet never went live. */
export async function readLiveRow(
  admin: unknown,
  sheetId: string,
  orgId: string,
): Promise<{ row: LiveDbRow | null; error: { message: string } | null }> {
  const { data, error } = await (admin as LiveRowClient)
    .from("run_of_show_live")
    .select(LIVE_ROW_COLUMNS)
    .eq("sheet_id", sheetId)
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) return { row: null, error };
  return { row: (data ?? null) as LiveDbRow | null, error: null };
}
