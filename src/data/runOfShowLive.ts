import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { LiveLogEntry, LiveStateName, RunOfShowLiveState } from "@/lib/runOfShow/live";

/**
 * Run of show live show calling (B1). The table and RPCs come from
 * 20261217010000_run_of_show_live.sql. Every call answers `{ ok, reason, state, server_now }`:
 * a refusal is `ok: false` with the current state and is returned, never thrown. Only a hard
 * error (forbidden, a bad argument) throws.
 */

export type LiveRpcReason =
  | "stale"
  | "not_caller"
  | "not_live"
  | "already_live"
  | "no_rows"
  | "no_next"
  | "no_back"
  /** The target row is locked by a reorder, insert or delete; nothing changed, try again. */
  | "busy";

export type LiveRpcResult = {
  ok: boolean;
  reason: LiveRpcReason | null;
  state: RunOfShowLiveState;
  serverNow: string;
};

/**
 * The live RPCs and run_of_show_live_log are not live until the migration merges, so the
 * generated types do not list them. This cast covers exactly those calls; delete it (and call
 * client.rpc / client.from directly) at the next type regeneration after the merge.
 */
type PendingLiveRpc =
  | "run_of_show_live_state"
  | "start_run_of_show_live"
  | "step_run_of_show_live"
  | "pause_run_of_show_live"
  | "resume_run_of_show_live"
  | "end_run_of_show_live"
  | "take_over_run_of_show_live"
  | "set_run_of_show_live_notes_column";
interface PendingLiveLogQuery extends PromiseLike<{ data: unknown; error: Error | null }> {
  eq(column: string, value: string): PendingLiveLogQuery;
  order(column: string, opts: { ascending: boolean }): PendingLiveLogQuery;
}
interface PendingLiveClient {
  rpc(fn: PendingLiveRpc, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: Error | null }>;
  from(table: "run_of_show_live_log"): { select(columns: string): PendingLiveLogQuery };
}
async function callPendingLiveRpc(
  client: SupabaseClient<Database>,
  fn: PendingLiveRpc,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await (client as unknown as PendingLiveClient).rpc(fn, args);
  if (error) throw error;
  return data;
}

/** run_of_show_live_json: the run_of_show_live row as snake_case plus caller_name. */
interface LiveStateJson {
  sheet_id: string;
  state: LiveStateName;
  current_row_id: string | null;
  current_started_at: string | null;
  paused_at: string | null;
  paused_seconds: number;
  show_started_at: string | null;
  planned_start_at: string | null;
  ended_at: string | null;
  caller_user_id: string | null;
  step_seq: number;
  keep_times: boolean;
  run_id: string | null;
  session: number | null;
  last_activity_at: string | null;
  /** Null in the idle default for a sheet without a live row. */
  updated_at: string | null;
  caller_name: string | null;
}

interface LiveResultJson {
  ok: boolean;
  reason: LiveRpcReason | null;
  state: LiveStateJson;
  server_now: string;
}

function toSession(n: number | null): 1 | 2 | 3 | null {
  return n === 1 || n === 2 || n === 3 ? n : null;
}

function toState(j: LiveStateJson): RunOfShowLiveState {
  return {
    sheetId: j.sheet_id,
    state: j.state,
    currentRowId: j.current_row_id,
    currentStartedAt: j.current_started_at,
    pausedAt: j.paused_at,
    pausedSeconds: j.paused_seconds,
    showStartedAt: j.show_started_at,
    plannedStartAt: j.planned_start_at,
    endedAt: j.ended_at,
    callerUserId: j.caller_user_id,
    stepSeq: j.step_seq,
    keepTimes: j.keep_times,
    runId: j.run_id,
    session: toSession(j.session),
    lastActivityAt: j.last_activity_at,
    updatedAt: j.updated_at,
    callerName: j.caller_name,
  };
}

async function callLive(
  client: SupabaseClient<Database>,
  fn: PendingLiveRpc,
  args: Record<string, unknown>,
): Promise<LiveRpcResult> {
  const r = (await callPendingLiveRpc(client, fn, args)) as LiveResultJson;
  return { ok: r.ok, reason: r.reason ?? null, state: toState(r.state), serverNow: r.server_now };
}

/** The state (idle default when the sheet never went live) and the server clock. */
export function fetchRunOfShowLiveState(client: SupabaseClient<Database>, sheetId: string): Promise<LiveRpcResult> {
  return callLive(client, "run_of_show_live_state", { p_sheet: sheetId });
}

export function startRunOfShowLive(
  client: SupabaseClient<Database>,
  a: { sheetId: string; session: 1 | 2 | 3 | null; keepTimes: boolean },
): Promise<LiveRpcResult> {
  return callLive(client, "start_run_of_show_live", {
    p_sheet: a.sheetId,
    p_session: a.session,
    p_keep_times: a.keepTimes,
  });
}

export function stepRunOfShowLive(
  client: SupabaseClient<Database>,
  a: { sheetId: string; expectedSeq: number; dir: "next" | "back" },
): Promise<LiveRpcResult> {
  return callLive(client, "step_run_of_show_live", {
    p_sheet: a.sheetId,
    p_expected_seq: a.expectedSeq,
    p_dir: a.dir,
  });
}

type SeqArgs = { sheetId: string; expectedSeq: number };

function seqArgs(a: SeqArgs): Record<string, unknown> {
  return { p_sheet: a.sheetId, p_expected_seq: a.expectedSeq };
}

export function pauseRunOfShowLive(client: SupabaseClient<Database>, a: SeqArgs): Promise<LiveRpcResult> {
  return callLive(client, "pause_run_of_show_live", seqArgs(a));
}

export function resumeRunOfShowLive(client: SupabaseClient<Database>, a: SeqArgs): Promise<LiveRpcResult> {
  return callLive(client, "resume_run_of_show_live", seqArgs(a));
}

export function endRunOfShowLive(client: SupabaseClient<Database>, a: SeqArgs): Promise<LiveRpcResult> {
  return callLive(client, "end_run_of_show_live", seqArgs(a));
}

export function takeOverRunOfShowLive(client: SupabaseClient<Database>, a: SeqArgs): Promise<LiveRpcResult> {
  return callLive(client, "take_over_run_of_show_live", seqArgs(a));
}

interface LiveLogRow {
  row_id: string | null;
  started_at: string;
  ended_at: string | null;
  paused_seconds: number;
}

/** Every play logged for a run, in play order (RLS: admins and producers of the org). */
export async function fetchRunOfShowLiveLog(
  client: SupabaseClient<Database>,
  a: { sheetId: string; runId: string },
): Promise<LiveLogEntry[]> {
  const { data, error } = await (client as unknown as PendingLiveClient)
    .from("run_of_show_live_log")
    .select("row_id, started_at, ended_at, paused_seconds")
    .eq("sheet_id", a.sheetId)
    .eq("run_id", a.runId)
    .order("started_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as LiveLogRow[]).map((r) => ({
    rowId: r.row_id,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    pausedSeconds: r.paused_seconds,
  }));
}

/** "Show while calling": a visible column key of the sheet, or null for none. */
export async function setRunOfShowLiveNotesColumn(
  client: SupabaseClient<Database>,
  a: { sheetId: string; key: string | null },
): Promise<void> {
  await callPendingLiveRpc(client, "set_run_of_show_live_notes_column", { p_sheet: a.sheetId, p_key: a.key });
}
