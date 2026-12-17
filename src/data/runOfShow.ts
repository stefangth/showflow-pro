import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type {
  InsertRunOfShowRowArgs,
  SetRunOfShowCellArgs,
  SetRunOfShowRowKindArgs,
} from "../../supabase/functions/_shared/rows.ts";
import type { OrgKind } from "@/lib/orgKind";
import type { LiveStateName, RunOfShowLiveState } from "@/lib/runOfShow/live";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { normalizeBuiltinColumns, type BuiltinColumnKey, type RunOfShowBuiltinColumns } from "@/lib/runOfShow/columns";
import type {
  RunOfShowColumn,
  RunOfShowRow,
  RunOfShowRowArtist,
  RunOfShowRowKind,
  RunOfShowSheet,
} from "@/types";

/**
 * Run of show (cue sheet) data access. Tables and RPCs come from
 * 20261215132624_run_of_show_schema.sql and 20261215150153_run_of_show_review_fixes.sql.
 * Row types live in src/types (generated rows with columns, cells and kind narrowed).
 */

export type { RunOfShowColumn, RunOfShowRow, RunOfShowRowArtist, RunOfShowRowKind, RunOfShowSheet };

type Fns = Database["public"]["Functions"];

export type RunOfShowRowWithArtists = RunOfShowRow & {
  artistIds: string[];
  /**
   * The segment the row was inserted from (run_of_show_rows.source_segment_id, templates and
   * segments migration). Set by fetchRunOfShow and fetchMyRunOfShowDates; absent elsewhere
   * (snapshots, fixtures), which reads as null.
   */
  sourceSegmentId?: string | null;
};

/** The sheet as fetchRunOfShow returns it: the template it was made from, or null. */
export type RunOfShowLoadedSheet = RunOfShowSheet & { copiedFromTemplateId: string | null };

export interface BookedArtist {
  artistId: string;
  name: string;
  status: "soft_booked" | "confirmed";
}

/**
 * run_of_show_copy_sources and copy_run_of_show come from 20261215184315_run_of_show_copy.sql,
 * which is not live until its PR merges, so the generated types do not list them. This cast
 * covers exactly those calls; delete it (and call client.rpc directly) at the next type
 * regeneration after the merge.
 */
type PendingRpc =
  | "run_of_show_copy_sources"
  | "copy_run_of_show"
  // 20261216170000_run_of_show_timed.sql
  | "set_run_of_show_row_timed"
  | "run_of_show_sheet_summaries"
  // 20261216200000_run_of_show_builtin_columns.sql (A1)
  | "update_run_of_show_builtin_column"
  // 20261216230000_run_of_show_history.sql (C1)
  | "save_run_of_show_version"
  | "list_run_of_show_versions"
  | "get_run_of_show_version_state"
  | "restore_run_of_show_version"
  // 20261217000000_run_of_show_templates_segments.sql
  | "list_run_of_show_templates"
  | "save_run_of_show_template"
  | "update_run_of_show_template"
  | "set_run_of_show_template_default"
  | "delete_run_of_show_template"
  | "run_of_show_template_dates"
  | "copy_run_of_show_from_template"
  | "save_run_of_show_segment"
  | "rename_run_of_show_segment"
  | "delete_run_of_show_segment"
  | "insert_run_of_show_segment";
interface PendingRpcClient {
  rpc(fn: PendingRpc, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: Error | null }>;
}
async function callPendingRpc(
  client: SupabaseClient<Database>,
  fn: PendingRpc,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await (client as unknown as PendingRpcClient).rpc(fn, args);
  if (error) throw error;
  return data;
}

interface RowWithArtistLinks extends RunOfShowRow {
  run_of_show_row_artists: { artist_id: string }[] | null;
  /** Not in the generated types until the templates and segments migration is live. */
  source_segment_id?: string | null;
}

function toRowWithArtists(r: RowWithArtistLinks): RunOfShowRowWithArtists {
  const { run_of_show_row_artists, source_segment_id, ...row } = r;
  return {
    ...row,
    artistIds: (run_of_show_row_artists ?? []).map((a) => a.artist_id),
    sourceSegmentId: source_segment_id ?? null,
  };
}

export async function fetchRunOfShow(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<{ sheet: RunOfShowLoadedSheet; rows: RunOfShowRowWithArtists[] } | null> {
  const { data: sheetData, error: sheetErr } = await client
    .from("run_of_show_sheets")
    .select("*")
    .eq("show_date_id", args.showDateId)
    .maybeSingle();
  if (sheetErr) throw sheetErr;
  if (!sheetData) return null;
  const raw = sheetData as unknown as RunOfShowSheet & { copied_from_template_id?: string | null };
  const { copied_from_template_id, ...sheetRest } = raw;
  const sheet: RunOfShowLoadedSheet = { ...sheetRest, copiedFromTemplateId: copied_from_template_id ?? null };

  const { data, error } = await client
    .from("run_of_show_rows")
    .select("*, run_of_show_row_artists(artist_id)")
    .eq("sheet_id", sheet.id)
    .order("position", { ascending: true });
  if (error) throw error;
  const rows = ((data ?? []) as unknown as RowWithArtistLinks[]).map(toRowWithArtists);
  return { sheet, rows };
}

/**
 * The one way to create a sheet: idempotent, returns the sheet id. `lang` picks the
 * default column labels; an existing sheet keeps its columns.
 */
export async function ensureRunOfShowSheet(
  client: SupabaseClient<Database>,
  args: { showDateId: string; lang: "en" | "de" },
): Promise<string> {
  const { data, error } = await client.rpc("ensure_run_of_show_sheet", {
    p_show_date: args.showDateId,
    p_lang: args.lang,
  });
  if (error) throw error;
  return data;
}

export async function insertRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { sheetId: string; afterRowId: string | null } & (
    | { kind: "item"; durationSeconds: number }
    | { kind: "section" | "note" }
  ),
): Promise<string> {
  const rpcArgs: InsertRunOfShowRowArgs = {
    p_sheet: args.sheetId,
    p_after_row: args.afterRowId,
    p_kind: args.kind,
    p_duration_seconds: args.kind === "item" ? args.durationSeconds : null,
  };
  const { data, error } = await client.rpc(
    "insert_run_of_show_row",
    rpcArgs as Fns["insert_run_of_show_row"]["Args"],
  );
  if (error) throw error;
  return data;
}

/**
 * Title only. Duration goes through setRunOfShowRowDuration (items only), and kind,
 * cells and position have their own RPCs. An empty patch makes no call.
 */
export async function updateRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { rowId: string; patch: { title?: string } },
): Promise<void> {
  if (args.patch.title === undefined) return;
  const { error } = await client
    .from("run_of_show_rows")
    .update({ title: args.patch.title })
    .eq("id", args.rowId);
  if (error) throw error;
}

/** Set an item's duration. Raises run_of_show_duration_not_item for a section or note. */
export async function setRunOfShowRowDuration(
  client: SupabaseClient<Database>,
  args: { rowId: string; durationSeconds: number },
): Promise<void> {
  const { error } = await client.rpc("set_run_of_show_row_duration", {
    p_row: args.rowId,
    p_duration_seconds: args.durationSeconds,
  });
  if (error) throw error;
}

/**
 * Leave an item out of timing (`timed = false`) or count it again. Raises
 * run_of_show_timed_not_item for a section or note.
 */
export async function setRunOfShowRowTimed(
  client: SupabaseClient<Database>,
  args: { rowId: string; timed: boolean },
): Promise<void> {
  await callPendingRpc(client, "set_run_of_show_row_timed", { p_row: args.rowId, p_timed: args.timed });
}

/** Row count and timed total per date, for the date cards. Dates without a sheet are absent. */
export interface RunOfShowSheetSummary {
  showDateId: string;
  /** Every row, sections and notes included. */
  rowCount: number;
  /** Timed item rows only. */
  totalSeconds: number;
  /** Item rows left out of timing. */
  untimedCount: number;
}

interface SheetSummaryRow {
  show_date_id: string;
  row_count: number;
  total_seconds: number;
  untimed_count: number;
}

/** At most this many ids per call; the RPC refuses more. */
export const RUN_OF_SHOW_SUMMARY_BATCH = 500;

/**
 * Summaries for the given dates, batched by RUN_OF_SHOW_SUMMARY_BATCH. RLS decides per id:
 * dates the caller cannot read, or of another org, simply return nothing.
 */
export async function fetchRunOfShowSheetSummaries(
  client: SupabaseClient<Database>,
  showDateIds: string[],
): Promise<RunOfShowSheetSummary[]> {
  const ids = [...new Set(showDateIds)];
  const out: RunOfShowSheetSummary[] = [];
  for (let i = 0; i < ids.length; i += RUN_OF_SHOW_SUMMARY_BATCH) {
    const data = (await callPendingRpc(client, "run_of_show_sheet_summaries", {
      p_show_date_ids: ids.slice(i, i + RUN_OF_SHOW_SUMMARY_BATCH),
    })) as SheetSummaryRow[] | null;
    for (const r of data ?? []) {
      out.push({
        showDateId: r.show_date_id,
        rowCount: r.row_count,
        totalSeconds: r.total_seconds,
        untimedCount: r.untimed_count,
      });
    }
  }
  return out;
}

/**
 * Empty a sheet's running order (every row and its artist links), keeping the sheet.
 * The only way to empty one: sheets have no DELETE policy. Returns the rows removed.
 */
export async function clearRunOfShow(
  client: SupabaseClient<Database>,
  args: { sheetId: string },
): Promise<number> {
  const { data, error } = await client.rpc("clear_run_of_show", { p_sheet: args.sheetId });
  if (error) throw error;
  return data ?? 0;
}

export async function setRunOfShowRowKind(
  client: SupabaseClient<Database>,
  args: { rowId: string; kind: "item"; durationSeconds: number } | { rowId: string; kind: "section" | "note" },
): Promise<void> {
  const rpcArgs: SetRunOfShowRowKindArgs = {
    p_row: args.rowId,
    p_kind: args.kind,
    p_duration_seconds: args.kind === "item" ? args.durationSeconds : null,
  };
  const { error } = await client.rpc(
    "set_run_of_show_row_kind",
    rpcArgs as Fns["set_run_of_show_row_kind"]["Args"],
  );
  if (error) throw error;
}

export async function setRunOfShowCell(
  client: SupabaseClient<Database>,
  args: { rowId: string; key: string; value: string | null },
): Promise<void> {
  const rpcArgs: SetRunOfShowCellArgs = { p_row: args.rowId, p_key: args.key, p_value: args.value };
  const { error } = await client.rpc("set_run_of_show_cell", rpcArgs as Fns["set_run_of_show_cell"]["Args"]);
  if (error) throw error;
}

export async function deleteRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { rowId: string },
): Promise<void> {
  const { error } = await client.from("run_of_show_rows").delete().eq("id", args.rowId);
  if (error) throw error;
}

export async function reorderRunOfShowRows(
  client: SupabaseClient<Database>,
  args: { sheetId: string; rowIds: string[] },
): Promise<void> {
  const { error } = await client.rpc("reorder_run_of_show_rows", { p_sheet: args.sheetId, p_row_ids: args.rowIds });
  if (error) throw error;
}

export async function updateRunOfShowColumn(
  client: SupabaseClient<Database>,
  args: { sheetId: string; key: string; patch: Partial<Omit<RunOfShowColumn, "key">> },
): Promise<void> {
  const { error } = await client.rpc("update_run_of_show_column", {
    p_sheet: args.sheetId,
    p_key: args.key,
    p_patch: args.patch,
  });
  if (error) throw error;
}

/** Append one column. The server picks the key and returns it. */
export async function addRunOfShowColumn(
  client: SupabaseClient<Database>,
  args: { sheetId: string; label: string },
): Promise<string> {
  const { data, error } = await client.rpc("add_run_of_show_column", {
    p_sheet: args.sheetId,
    p_label: args.label,
  });
  if (error) throw error;
  return data;
}

/**
 * Rename, resize, hide or show a built-in column (time, duration, title, artists). A field
 * sent as null is cleared back to its default: `{ label: null }` is "Reset to default name".
 */
export async function updateRunOfShowBuiltinColumn(
  client: SupabaseClient<Database>,
  args: {
    sheetId: string;
    key: BuiltinColumnKey;
    patch: { label?: string | null; width?: number; visible?: boolean };
  },
): Promise<void> {
  await callPendingRpc(client, "update_run_of_show_builtin_column", {
    p_sheet: args.sheetId,
    p_key: args.key,
    p_patch: args.patch,
  });
}

/**
 * Swap one column (built-in or department key) with its nearest visible neighbour in the
 * effective display order. A no-op at either end. Mirrored by moveKey in
 * src/lib/runOfShow/columns.ts.
 */
export async function moveRunOfShowColumn(
  client: SupabaseClient<Database>,
  args: { sheetId: string; key: string; dir: -1 | 1 },
): Promise<void> {
  const { error } = await client.rpc("move_run_of_show_column", {
    p_sheet: args.sheetId,
    p_key: args.key,
    p_dir: args.dir,
  });
  if (error) throw error;
}

/**
 * Remove one column and delete its text from every row. Destructive: hide keeps the text.
 * Only this key is touched, so a column another editor just added is never lost.
 */
export async function removeRunOfShowColumn(
  client: SupabaseClient<Database>,
  args: { sheetId: string; key: string },
): Promise<void> {
  const { error } = await client.rpc("remove_run_of_show_column", {
    p_sheet: args.sheetId,
    p_key: args.key,
  });
  if (error) throw error;
}

export async function setRowArtists(
  client: SupabaseClient<Database>,
  args: { rowId: string; artistIds: string[] },
): Promise<void> {
  const { error } = await client.rpc("set_run_of_show_row_artists", {
    p_row: args.rowId,
    p_artist_ids: args.artistIds,
  });
  if (error) throw error;
}

interface BookedArtistRow {
  status: "soft_booked" | "confirmed";
  artist_id: string;
  artist: { id: string; name: string } | null;
}

/**
 * Artists booked (soft_booked or confirmed) on the date, by name, for the row artist picker.
 * Editor-only (admin and Production Team): an artist cannot read other artists' bookings or
 * artist rows under RLS, so for an artist this returns at most themself. The artist view of
 * who shares the stage must use the run_of_show_artist_names RPC instead.
 */
export async function fetchBookedArtistsForDate(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<BookedArtist[]> {
  const { data, error } = await client
    .from("bookings")
    .select("status, artist_id, artist:artists(id, name)")
    .eq("show_date_id", args.showDateId)
    .in("status", ["soft_booked", "confirmed"]);
  if (error) throw error;
  return ((data ?? []) as unknown as BookedArtistRow[])
    .filter((b) => b.artist)
    .map((b) => ({ artistId: b.artist_id, name: b.artist!.name, status: b.status }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Rows on the date's sheet (0 when there is no sheet). Feeds the hard-delete guard. */
export async function fetchRunOfShowRowCount(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<number> {
  const { data: sheet, error: sheetErr } = await client
    .from("run_of_show_sheets")
    .select("id")
    .eq("show_date_id", args.showDateId)
    .maybeSingle();
  if (sheetErr) throw sheetErr;
  if (!sheet) return 0;
  const { count, error } = await client
    .from("run_of_show_rows")
    .select("id", { count: "exact", head: true })
    .eq("sheet_id", sheet.id);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Display names of the artists linked on a sheet. Readable by everyone who can read the sheet,
 * including a booked artist, who cannot read other artists' rows directly.
 */
export async function fetchRunOfShowArtistNames(
  client: SupabaseClient<Database>,
  args: { sheetId: string },
): Promise<{ artist_id: string; name: string }[]> {
  const { data, error } = await client.rpc("run_of_show_artist_names", { p_sheet: args.sheetId });
  if (error) throw error;
  return data ?? [];
}

/** A show date with the identity the editor header shows. */
export interface RunOfShowDate {
  id: string;
  date: string;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  duration_minutes: number | null;
  venue: string | null;
  show: { program: string | null; sub_program: string | null } | null;
  city: { id: string; name: string; time_zone?: string | null } | null;
}

/** The date behind a run of show page, or null when it does not exist or is not readable. */
export async function fetchRunOfShowDate(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<RunOfShowDate | null> {
  const { data, error } = await client
    .from("show_dates")
    .select(
      "id, date, session_1, session_2, session_3, duration_minutes, venue, show:shows(program, sub_program), city:cities(id, name, time_zone)",
    )
    .eq("id", args.showDateId)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as RunOfShowDate | null) ?? null;
}

/** The viewer's own active booking status on a date (null when none). */
export async function fetchMyBookingStatusOnDate(
  client: SupabaseClient<Database>,
  args: { showDateId: string; artistId: string },
): Promise<string | null> {
  const { data, error } = await client
    .from("bookings")
    .select("status")
    .eq("show_date_id", args.showDateId)
    .eq("artist_id", args.artistId)
    .neq("status", "cancelled")
    .limit(1);
  if (error) throw error;
  return ((data ?? []) as { status: string }[])[0]?.status ?? null;
}

/** A date whose sheet can seed another date's running order (run_of_show_copy_sources). */
export interface RunOfShowCopySource {
  sheetId: string;
  showDateId: string;
  date: string;
  venue: string | null;
  status: string;
  rowCount: number;
  suggested: boolean;
}

interface CopySourceRow {
  sheet_id: string;
  show_date_id: string;
  date: string;
  venue: string | null;
  status: string;
  row_count: number;
  suggested: boolean;
}

/** Dates of the same show with a non-empty sheet, newest first. Empty for non-editors. */
export async function fetchRunOfShowCopySources(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<RunOfShowCopySource[]> {
  const data = await callPendingRpc(client, "run_of_show_copy_sources", { p_show_date: args.showDateId });
  return ((data ?? []) as CopySourceRow[]).map((r) => ({
    sheetId: r.sheet_id,
    showDateId: r.show_date_id,
    date: r.date,
    venue: r.venue,
    status: r.status,
    rowCount: r.row_count,
    suggested: r.suggested,
  }));
}

/**
 * Copy a source sheet onto the date, all or nothing. Returns the target sheet id. Without
 * `replace`, a target that has rows answers run_of_show_copy_target_not_empty.
 */
export async function copyRunOfShow(
  client: SupabaseClient<Database>,
  args: { showDateId: string; sourceSheetId: string; replace: boolean },
): Promise<string> {
  const data = await callPendingRpc(client, "copy_run_of_show", {
    p_show_date: args.showDateId,
    p_source_sheet: args.sourceSheetId,
    p_replace: args.replace,
  });
  return data as string;
}

/** The date a sheet belongs to (provenance line), or null when the sheet is gone or unreadable. */
export async function fetchRunOfShowSheetDate(
  client: SupabaseClient<Database>,
  args: { sheetId: string },
): Promise<{ date: string } | null> {
  const { data, error } = await client
    .from("run_of_show_sheets")
    .select("id, show_dates(date)")
    .eq("id", args.sheetId)
    .maybeSingle();
  if (error) throw error;
  const row = data as unknown as { show_dates: { date: string } | null } | null;
  return row?.show_dates ? { date: row.show_dates.date } : null;
}

/* ---------------------------------------------------------------------------
 * Share links (run-of-show-ops, run-of-show-view)
 * ------------------------------------------------------------------------- */

/**
 * The public snapshot, mirrored by hand from supabase/functions/run-of-show-view/snapshot.ts
 * (importing that file would pull the edge runtime types into the app project).
 * No ids of any kind, no artist names, no planned duration, no city, no token.
 */
/** Mirrors PublicColumnKind in supabase/functions/run-of-show-view/snapshot.ts. */
export type RunOfShowPublicColumnKind = "time" | "duration" | "title" | "cell";

export interface RunOfShowPublicSnapshot {
  show: { program: string | null; subProgram: string | null };
  /** YYYY-MM-DD */
  date: string;
  venue: string | null;
  /** Only set sessions, in order; empty when Time is hidden. `start` is the Postgres time, e.g. "19:30:00". Row durations are null when Time and Length are both hidden. */
  sessions: { number: 1 | 2 | 3; start: string }[];
  /**
   * Snapshot v3: visible display columns only, in the sheet's display order, built-ins
   * included. `label` is null for a built-in with no typed name (the page shows its own
   * localized default) and always a string for `cell`. Artists never appears. A cached v2
   * answer has no `kind` and only department columns: read it with `publicDisplayColumns`.
   */
  columns: { key: string; kind: RunOfShowPublicColumnKind; label: string | null; width: number }[];
  rows: {
    position: number;
    kind: RunOfShowRowKind;
    title: string;
    durationSeconds: number | null;
    cells: Record<string, string>;
    /** False when an item is left out of timing. */
    timed: boolean;
  }[];
  updatedAt: string;
  orgKind: OrgKind;
  allowGerman: boolean;
}

/**
 * Snapshot v4 live block, mirrored from PublicLive in run-of-show-view/snapshot.ts. The current
 * row is named by its position only. `idle`: every field null but `state` and `serverNow`. A
 * link with Time and Length both hidden: the seven timing fields are null.
 */
export interface RunOfShowPublicLive {
  state: LiveStateName;
  /** Position of the current row; null unless live or paused and the row is in the snapshot. */
  currentPosition: number | null;
  /** ISO; live or paused only. */
  currentStartedAt: string | null;
  /** ISO; paused only. */
  pausedAt: string | null;
  /** Live or paused only. */
  pausedSeconds: number | null;
  /** ISO; live, paused or ended. */
  showStartedAt: string | null;
  /** ISO; live, paused or ended. */
  plannedStartAt: string | null;
  /** ISO; planned start plus the date's planned minutes, else plus the timed total. */
  plannedEndAt: string | null;
  /** ISO; ended only (an abandoned run: its last activity). */
  endedAt: string | null;
  /** ISO; the server clock when the body was built. */
  serverNow: string;
}

/** A sheet link's snapshot (v4): the v3 sheet plus its kind, the date's zone and the live block. */
export interface RunOfShowPublicSheet extends RunOfShowPublicSnapshot {
  kind: "sheet";
  /** IANA zone of the date. */
  timeZone: string;
  live: RunOfShowPublicLive;
}

/**
 * A timer link's snapshot, mirrored from RunOfShowTimerSnapshot in run-of-show-view/snapshot.ts.
 * Ignores the link's columns: no venue, no cells, no artists, no sections, notes or untimed rows.
 */
export interface RunOfShowPublicTimer {
  kind: "timer";
  show: { program: string | null; subProgram: string | null };
  /** YYYY-MM-DD */
  date: string;
  /** IANA zone of the date. */
  timeZone: string;
  /** Every set session, whatever the columns. `start` is the Postgres time, e.g. "19:30:00". */
  sessions: { number: 1 | 2 | 3; start: string }[];
  /** show_dates.duration_minutes. */
  plannedMinutes: number | null;
  /** Timed items in position order. Titles are "" when the sheet hides Title; a null length is 0. */
  rows: { position: number; title: string; durationSeconds: number }[];
  /** Always carries timing. */
  live: RunOfShowPublicLive;
  updatedAt: string;
  orgKind: OrgKind;
  allowGerman: boolean;
}

const LIVE_STATE_NAMES: readonly string[] = ["idle", "live", "paused", "ended"];

function stringOrNull(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function numberOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Reads the live block field by field; anything missing or unknown reads as idle or null. */
function normalisePublicLive(raw: unknown, nowIso: string): RunOfShowPublicLive {
  const l = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const state = typeof l.state === "string" && LIVE_STATE_NAMES.includes(l.state) ? (l.state as LiveStateName) : "idle";
  return {
    state,
    currentPosition: numberOrNull(l.currentPosition),
    currentStartedAt: stringOrNull(l.currentStartedAt),
    pausedAt: stringOrNull(l.pausedAt),
    pausedSeconds: numberOrNull(l.pausedSeconds),
    showStartedAt: stringOrNull(l.showStartedAt),
    plannedStartAt: stringOrNull(l.plannedStartAt),
    plannedEndAt: stringOrNull(l.plannedEndAt),
    endedAt: stringOrNull(l.endedAt),
    serverNow: stringOrNull(l.serverNow) ?? nowIso,
  };
}

/**
 * The snapshot as the pages read it. A cached v3 body (no `kind`) reads as a sheet with an idle
 * live block, the workspace default zone, and `nowIso` as its server clock.
 */
export function normalisePublicSnapshot(
  raw: unknown,
  nowIso?: string,
): RunOfShowPublicSheet | RunOfShowPublicTimer {
  const r = (raw ?? {}) as Record<string, unknown>;
  // A stable fallback (the snapshot's own updatedAt) keeps structural sharing across refetches.
  const live = normalisePublicLive(r.live, nowIso ?? stringOrNull(r.updatedAt) ?? new Date().toISOString());
  const timeZone = typeof r.timeZone === "string" && r.timeZone ? r.timeZone : DEFAULT_TIME_ZONE;
  if (r.kind === "timer") return { ...(r as unknown as RunOfShowPublicTimer), kind: "timer", timeZone, live };
  return { ...(r as unknown as RunOfShowPublicSnapshot), kind: "sheet", timeZone, live };
}

/**
 * The public block as a RunOfShowLiveState, so the B1 live math runs on it. The current row is
 * `p<position>` (publicViewRows ids rows that way); there is no sheet id, caller, run or step.
 *
 * The block carries no last activity, but the server already normalised an abandoned run
 * (Decision 3) when it built the body at `serverNow`. So `serverNow` stands in for the last
 * activity: client code that runs followState on this (the timer) must not read a run the
 * server just reported live as abandoned for want of a timestamp.
 */
export function publicLiveToState(live: RunOfShowPublicLive): RunOfShowLiveState {
  return {
    sheetId: "",
    state: live.state,
    currentRowId: live.currentPosition === null ? null : `p${live.currentPosition}`,
    currentStartedAt: live.currentStartedAt,
    pausedAt: live.pausedAt,
    pausedSeconds: live.pausedSeconds ?? 0,
    showStartedAt: live.showStartedAt,
    plannedStartAt: live.plannedStartAt,
    endedAt: live.endedAt,
    callerUserId: null,
    stepSeq: 0,
    keepTimes: false,
    runId: null,
    session: null,
    lastActivityAt: live.serverNow,
    updatedAt: null,
    callerName: null,
  };
}

/** Mirrors LINK_KINDS in supabase/functions/_shared/shareLinks.ts (the table check). */
export type RunOfShowShareLinkKind = "sheet" | "timer";

/**
 * A share link as editors list it (A2). No token: only its SHA-256 is stored, and editors
 * cannot even read that (column grants). The raw token exists once, in the create answer.
 */
export interface RunOfShowShareLink {
  id: string;
  /** Optional label, 1 to 60 characters, or null. */
  name: string | null;
  /** Keys the link shows; always holds "title", never "artists". May hold keys the sheet hides. */
  columns: string[];
  kind: RunOfShowShareLinkKind;
  expiresAt: string;
  createdAt: string;
}

/** The create answer: the only time the raw token reaches the client. */
export interface CreatedRunOfShowShareLink extends RunOfShowShareLink {
  token: string;
}

interface ShareLinkRow {
  id: string;
  name?: string | null;
  columns?: unknown;
  kind?: string | null;
  expires_at: string;
  created_at?: string;
}

function linkColumnsOf(raw: unknown): string[] {
  const keys = Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string") : [];
  return keys.length > 0 ? keys : ["title"];
}

function toShareLink(r: ShareLinkRow, createdAt: string): RunOfShowShareLink {
  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name : null,
    columns: linkColumnsOf(r.columns),
    kind: r.kind === "timer" ? "timer" : "sheet",
    expiresAt: r.expires_at,
    createdAt: r.created_at ?? createdAt,
  };
}

/** Active (not revoked, not expired) links of a sheet, newest first. Readable by editors only (RLS). */
export async function fetchRunOfShowShareLinks(
  client: SupabaseClient<Database>,
  args: { sheetId: string; now?: Date },
): Promise<RunOfShowShareLink[]> {
  const nowIso = (args.now ?? new Date()).toISOString();
  const { data, error } = await client
    .from("run_of_show_share_links")
    .select("id, name, columns, kind, expires_at, created_at")
    .eq("sheet_id", args.sheetId)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as ShareLinkRow[]).map((r) => toShareLink(r, r.created_at ?? ""));
}

/**
 * supabase-js wraps a non-2xx answer in a FunctionsHttpError whose `context` is the raw
 * Response. Returns the JSON body it carries, or null when there is none to read.
 */
async function errorBody(error: unknown): Promise<Record<string, unknown> | null> {
  const ctx = (error as { context?: Response } | null)?.context;
  if (!ctx || typeof ctx.json !== "function") return null;
  try {
    const body: unknown = await ctx.json();
    return body !== null && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Throws Error(code) for run-of-show-ops errors so runOfShowErrorKey can map the code. */
async function throwOpsError(error: unknown): Promise<never> {
  const body = await errorBody(error);
  const code = body && typeof body.error === "string" ? body.error : null;
  if (code) throw new Error(code);
  throw error instanceof Error ? error : new Error("run_of_show_ops_failed");
}

/**
 * `expiresOn` is a YYYY-MM-DD day (Europe/Berlin, end of day) or null for the server default.
 * `name` is trimmed by the server (blank stores null). `columns` omitted: the server uses the
 * sheet's visible columns. `kind` defaults to "sheet"; a timer link never sends `columns` (the
 * server stores ["title"] and answers 400 invalid_columns if it gets any). The answer carries
 * the raw token, the only time it is ever sent.
 */
export async function createRunOfShowShareLink(
  client: SupabaseClient<Database>,
  args: {
    sheetId: string;
    kind?: RunOfShowShareLinkKind;
    expiresOn?: string | null;
    name?: string | null;
    columns?: string[];
  },
): Promise<CreatedRunOfShowShareLink> {
  const kind: RunOfShowShareLinkKind = args.kind ?? "sheet";
  const body: Record<string, unknown> = {
    action: "link_create",
    sheet_id: args.sheetId,
    expires_on: args.expiresOn ?? null,
    name: args.name ?? null,
    kind,
  };
  if (kind === "sheet" && args.columns !== undefined) body.columns = args.columns;
  const { data, error } = await client.functions.invoke("run-of-show-ops", { body });
  if (error) return throwOpsError(error);
  const link = (data as { link?: ShareLinkRow & { token?: unknown } } | null)?.link;
  if (!link || typeof link.token !== "string") throw new Error("run_of_show_ops_failed");
  return { ...toShareLink(link, new Date().toISOString()), token: link.token };
}

/** Renames a live link or changes its columns. Expiry and kind never change. 409 link_inactive otherwise. */
export async function updateRunOfShowShareLink(
  client: SupabaseClient<Database>,
  args: { linkId: string; name?: string | null; columns?: string[] },
): Promise<RunOfShowShareLink> {
  const body: Record<string, unknown> = { action: "link_update", link_id: args.linkId };
  if (args.name !== undefined) body.name = args.name;
  if (args.columns !== undefined) body.columns = args.columns;
  const { data, error } = await client.functions.invoke("run-of-show-ops", { body });
  if (error) return throwOpsError(error);
  const link = (data as { link?: ShareLinkRow } | null)?.link;
  if (!link) throw new Error("run_of_show_ops_failed");
  return toShareLink(link, new Date().toISOString());
}

export async function revokeRunOfShowShareLink(
  client: SupabaseClient<Database>,
  args: { linkId: string },
): Promise<void> {
  const { error } = await client.functions.invoke("run-of-show-ops", {
    body: { action: "link_revoke", link_id: args.linkId },
  });
  if (error) await throwOpsError(error);
}

export type RunOfShowPublicRefusal = "not_found" | "revoked" | "expired" | "rate_limited";

export type RunOfShowPublicResult =
  | { ok: true; snapshot: RunOfShowPublicSheet | RunOfShowPublicTimer }
  | { ok: false; reason: RunOfShowPublicRefusal; retryAfterSeconds?: number };

const REFUSALS: readonly string[] = ["not_found", "revoked", "expired", "rate_limited"];

/** Whole seconds from a Retry-After header on the error's Response, or undefined. */
function retryAfterOf(error: unknown): number | undefined {
  const headers = (error as { context?: { headers?: unknown } } | null)?.context?.headers;
  let raw: unknown;
  if (headers && typeof (headers as Headers).get === "function") raw = (headers as Headers).get("Retry-After");
  else if (headers && typeof headers === "object") {
    const h = headers as Record<string, unknown>;
    raw = h["Retry-After"] ?? h["retry-after"];
  }
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : typeof raw === "number" ? raw : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * The public view is a GET so the browser's HTTP cache revalidates it with the ETag on its own:
 * never set If-None-Match here (the function's CORS preflight does not allow it). A 429 carries
 * Retry-After (exposed by the function), returned as `retryAfterSeconds`.
 */
export async function fetchRunOfShowPublicSnapshot(
  client: SupabaseClient<Database>,
  args: { token: string },
): Promise<RunOfShowPublicResult> {
  const { data, error } = await client.functions.invoke(
    `run-of-show-view?token=${encodeURIComponent(args.token)}`,
    { method: "GET" },
  );
  if (error) {
    // 404 not_found, 410 revoked|expired and 429 rate_limited carry {ok:false, reason}.
    const body = await errorBody(error);
    const reason = body && typeof body.reason === "string" ? body.reason : null;
    if (reason && REFUSALS.includes(reason)) {
      const refusal: RunOfShowPublicResult = { ok: false, reason: reason as RunOfShowPublicRefusal };
      const retryAfterSeconds = reason === "rate_limited" ? retryAfterOf(error) : undefined;
      if (retryAfterSeconds !== undefined) refusal.retryAfterSeconds = retryAfterSeconds;
      return refusal;
    }
    throw error;
  }
  const body = data as { ok?: boolean; snapshot?: unknown } | null;
  if (!body?.ok || !body.snapshot) throw new Error("run_of_show_view_failed");
  return { ok: true, snapshot: normalisePublicSnapshot(body.snapshot) };
}

/** An upcoming date the viewing artist is booked on whose run of show has at least one row. */
export interface MyRunOfShowDate {
  showDateId: string;
  date: string;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  duration_minutes: number | null;
  venue: string | null;
  show: { program: string | null; sub_program: string | null } | null;
  bookingStatus: "soft_booked" | "confirmed";
  sheet: { id: string; updated_at: string };
  rows: RunOfShowRowWithArtists[];
}

interface MyBookedDateRow {
  status: "soft_booked" | "confirmed";
  show_date: {
    id: string;
    date: string;
    session_1: string | null;
    session_2: string | null;
    session_3: string | null;
    duration_minutes: number | null;
    venue: string | null;
    show: { program: string | null; sub_program: string | null } | null;
  } | null;
}

/** Keeps `.in()` filters short enough for a URL. */
const IN_CHUNK = 100;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += IN_CHUNK) out.push(items.slice(i, i + IN_CHUNK));
  return out;
}

/**
 * The artist's own upcoming booked dates (soft booked or confirmed, `fromDate` onward) that have
 * a run of show with rows, soonest first, each with its rows. Feeds the artist entry points
 * (dashboard "Up next" card, the run of show link on Availability). RLS is the real gate: a
 * booked artist reads only sheets of dates they are booked on, and only while the module is on.
 */
export async function fetchMyRunOfShowDates(
  client: SupabaseClient<Database>,
  args: { artistId: string; fromDate: string },
): Promise<MyRunOfShowDate[]> {
  const { data: bookingData, error: bookingErr } = await client
    .from("bookings")
    .select(
      "status, show_date:show_dates(id, date, session_1, session_2, session_3, duration_minutes, venue, show:shows(program, sub_program))",
    )
    .eq("artist_id", args.artistId)
    .in("status", ["soft_booked", "confirmed"]);
  if (bookingErr) throw bookingErr;
  const booked = new Map<string, MyBookedDateRow>();
  for (const b of (bookingData ?? []) as unknown as MyBookedDateRow[]) {
    if (b.show_date && b.show_date.date >= args.fromDate) booked.set(b.show_date.id, b);
  }
  if (booked.size === 0) return [];

  const sheets: { id: string; show_date_id: string; updated_at: string }[] = [];
  for (const ids of chunks([...booked.keys()])) {
    const { data, error } = await client
      .from("run_of_show_sheets")
      .select("id, show_date_id, updated_at")
      .in("show_date_id", ids);
    if (error) throw error;
    sheets.push(...((data ?? []) as { id: string; show_date_id: string; updated_at: string }[]));
  }
  if (sheets.length === 0) return [];

  const rowsBySheet = new Map<string, RunOfShowRowWithArtists[]>();
  for (const ids of chunks(sheets.map((s) => s.id))) {
    const { data, error } = await client
      .from("run_of_show_rows")
      .select("*, run_of_show_row_artists(artist_id)")
      .in("sheet_id", ids)
      .order("position", { ascending: true });
    if (error) throw error;
    for (const r of (data ?? []) as unknown as RowWithArtistLinks[]) {
      const row = toRowWithArtists(r);
      const list = rowsBySheet.get(row.sheet_id) ?? [];
      list.push(row);
      rowsBySheet.set(row.sheet_id, list);
    }
  }

  const out: MyRunOfShowDate[] = [];
  for (const sheet of sheets) {
    const rows = rowsBySheet.get(sheet.id) ?? [];
    const b = booked.get(sheet.show_date_id);
    if (!b?.show_date || rows.length === 0) continue;
    rows.sort((x, y) => x.position - y.position);
    out.push({
      showDateId: b.show_date.id,
      date: b.show_date.date,
      session_1: b.show_date.session_1,
      session_2: b.show_date.session_2,
      session_3: b.show_date.session_3,
      duration_minutes: b.show_date.duration_minutes,
      venue: b.show_date.venue,
      show: b.show_date.show,
      bookingStatus: b.status,
      sheet: { id: sheet.id, updated_at: sheet.updated_at },
      rows,
    });
  }
  return out.sort(
    (x, y) =>
      x.date.localeCompare(y.date) || (x.session_1 ?? "99").localeCompare(y.session_1 ?? "99"),
  );
}

// ── Version history (C1) ─────────────────────────────────────────────────────

export type RunOfShowVersionKind = "session" | "checkpoint" | "named";

/** Counts per change kind, as run_of_show_snapshot_diff stores them. Zero counts are absent. */
export interface RunOfShowVersionSummary {
  rows_added?: number;
  rows_removed?: number;
  rows_moved?: number;
  titles?: number;
  lengths?: number;
  kinds?: number;
  timed?: number;
  artists?: number;
  cells?: Record<string, number>;
  columns_added?: number;
  columns_removed?: number;
  columns_renamed?: number;
  renamed?: string[];
  moved?: string[];
}

export interface RunOfShowVersion {
  id: string;
  kind: RunOfShowVersionKind;
  label: string | null;
  reason: string | null;
  meta: Record<string, unknown>;
  summary: RunOfShowVersionSummary | null;
  createdAt: string;
  lastEditAt: string;
  createdByName: string | null;
  editorNames: (string | null)[];
  hasAfter: boolean;
}

interface VersionRow {
  id: string;
  kind: RunOfShowVersionKind;
  label: string | null;
  reason: string | null;
  meta: Record<string, unknown> | null;
  summary: RunOfShowVersionSummary | null;
  created_at: string;
  last_edit_at: string;
  created_by_name: string | null;
  editor_names: (string | null)[] | null;
  has_after: boolean;
}

/** The newest 200 entries of a sheet's history (editors only), newest first. */
export async function fetchRunOfShowVersions(
  client: SupabaseClient<Database>,
  args: { sheetId: string },
): Promise<RunOfShowVersion[]> {
  const data = (await callPendingRpc(client, "list_run_of_show_versions", {
    p_sheet: args.sheetId,
  })) as VersionRow[] | null;
  return (data ?? []).map((r) => ({
    id: r.id,
    kind: r.kind,
    label: r.label,
    reason: r.reason,
    meta: r.meta ?? {},
    summary: r.summary,
    createdAt: r.created_at,
    lastEditAt: r.last_edit_at,
    createdByName: r.created_by_name,
    editorNames: r.editor_names ?? [],
    hasAfter: r.has_after,
  }));
}

export interface RunOfShowVersionState {
  snapshot: {
    columns: RunOfShowColumn[];
    builtin_columns: RunOfShowBuiltinColumns;
    column_order: string[];
    rows: RunOfShowRowWithArtists[];
  };
  artistNames: { id: string; name: string }[];
}

interface VersionStateRow {
  snapshot: {
    columns?: RunOfShowColumn[] | null;
    builtin_columns?: unknown;
    column_order?: unknown;
    rows?:
      | (Omit<RunOfShowRow, "sheet_id" | "org_id" | "created_at" | "updated_at"> & { artist_ids?: string[] | null })[]
      | null;
  };
  artist_names?: { id: string; name: string }[] | null;
}

/** What restoring the entry would produce, for the read only preview. Null when nothing to restore. */
export async function fetchRunOfShowVersionState(
  client: SupabaseClient<Database>,
  args: { versionId: string },
): Promise<RunOfShowVersionState | null> {
  const data = (await callPendingRpc(client, "get_run_of_show_version_state", {
    p_version: args.versionId,
  })) as VersionStateRow | null;
  if (!data) return null;
  const snap = data.snapshot;
  return {
    snapshot: {
      columns: snap.columns ?? [],
      builtin_columns: normalizeBuiltinColumns(snap.builtin_columns),
      column_order: Array.isArray(snap.column_order)
        ? snap.column_order.filter((k): k is string => typeof k === "string")
        : [],
      rows: (snap.rows ?? []).map(({ artist_ids, ...row }) => ({
        ...(row as unknown as RunOfShowRow),
        artistIds: artist_ids ?? [],
      })),
    },
    artistNames: data.artist_names ?? [],
  };
}

/** Stores the sheet as a named version (1 to 80 characters) and returns its id. */
export async function saveRunOfShowVersion(
  client: SupabaseClient<Database>,
  args: { sheetId: string; label: string },
): Promise<string> {
  const data = await callPendingRpc(client, "save_run_of_show_version", {
    p_sheet: args.sheetId,
    p_label: args.label,
  });
  return data as string;
}

/** Makes the sheet match the entry. The sheet as it was is kept as a checkpoint, so it can be undone. */
export async function restoreRunOfShowVersion(
  client: SupabaseClient<Database>,
  args: { versionId: string },
): Promise<void> {
  await callPendingRpc(client, "restore_run_of_show_version", { p_version: args.versionId });
}

// ── Templates and segments (20261217000000_run_of_show_templates_segments.sql) ──

/** A saved run of show template, as the library list (list_run_of_show_templates) shows it. */
export interface RunOfShowTemplate {
  id: string;
  name: string;
  description: string | null;
  rowCount: number;
  totalSeconds: number;
  /** Department column labels, in order. */
  columnLabels: string[];
  /** The show this template is offered first for, or null. */
  defaultShowId: string | null;
  /** Sheets made from the template that still have rows. */
  usedOn: number;
  updatedAt: string;
}

interface TemplateRow {
  id: string;
  name: string;
  description: string | null;
  row_count: number;
  total_seconds: number;
  column_labels: (string | null)[] | null;
  default_show_id: string | null;
  used_on: number;
  updated_at: string;
}

/** The org's templates, by name. Editors only: the RPC raises run_of_show_forbidden otherwise. */
export async function fetchRunOfShowTemplates(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<RunOfShowTemplate[]> {
  const data = (await callPendingRpc(client, "list_run_of_show_templates", { p_org: args.orgId })) as
    | TemplateRow[]
    | null;
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    rowCount: r.row_count,
    totalSeconds: r.total_seconds,
    columnLabels: (r.column_labels ?? []).map((l) => l ?? ""),
    defaultShowId: r.default_show_id,
    usedOn: r.used_on,
    updatedAt: r.updated_at,
  }));
}

/**
 * Saves the sheet's rows and columns as a new template and returns its id. With
 * `defaultForShow`, it becomes the one offered first for the sheet's show.
 */
export async function saveRunOfShowTemplate(
  client: SupabaseClient<Database>,
  args: { sheetId: string; name: string; description: string | null; defaultForShow: boolean },
): Promise<string> {
  const data = await callPendingRpc(client, "save_run_of_show_template", {
    p_sheet: args.sheetId,
    p_name: args.name,
    p_description: args.description,
    p_default_for_show: args.defaultForShow,
  });
  return data as string;
}

/** Renames a template and sets its description (blank clears it). */
export async function updateRunOfShowTemplate(
  client: SupabaseClient<Database>,
  args: { templateId: string; name: string; description: string | null },
): Promise<void> {
  await callPendingRpc(client, "update_run_of_show_template", {
    p_template: args.templateId,
    p_name: args.name,
    p_description: args.description,
  });
}

/** Makes the template the one offered first for a show (taken from any other), or clears it with null. */
export async function setRunOfShowTemplateDefault(
  client: SupabaseClient<Database>,
  args: { templateId: string; showId: string | null },
): Promise<void> {
  await callPendingRpc(client, "set_run_of_show_template_default", {
    p_template: args.templateId,
    p_show: args.showId,
  });
}

/** Deletes a template. Sheets made from it keep their rows; only the link goes. */
export async function deleteRunOfShowTemplate(
  client: SupabaseClient<Database>,
  args: { templateId: string },
): Promise<void> {
  await callPendingRpc(client, "delete_run_of_show_template", { p_template: args.templateId });
}

/** A date whose sheet was made from a template and still has rows ("Used on"). */
export interface RunOfShowTemplateDate {
  showDateId: string;
  date: string;
  showTitle: string;
  venue: string | null;
}

interface TemplateDateRow {
  show_date_id: string;
  date: string;
  show_title: string | null;
  venue: string | null;
}

export async function fetchRunOfShowTemplateDates(
  client: SupabaseClient<Database>,
  args: { templateId: string },
): Promise<RunOfShowTemplateDate[]> {
  const data = (await callPendingRpc(client, "run_of_show_template_dates", { p_template: args.templateId })) as
    | TemplateDateRow[]
    | null;
  return (data ?? []).map((r) => ({
    showDateId: r.show_date_id,
    date: r.date,
    showTitle: r.show_title ?? "",
    venue: r.venue,
  }));
}

/**
 * Applies a template to the date, all or nothing, and returns the target sheet id. Without
 * `replace`, a target that has rows answers run_of_show_copy_target_not_empty.
 */
export async function copyRunOfShowFromTemplate(
  client: SupabaseClient<Database>,
  args: { showDateId: string; templateId: string; replace: boolean },
): Promise<string> {
  const data = await callPendingRpc(client, "copy_run_of_show_from_template", {
    p_show_date: args.showDateId,
    p_template: args.templateId,
    p_replace: args.replace,
  });
  return data as string;
}

/** A saved run of rows (up to 30) that can be inserted into any sheet of the org. */
export interface RunOfShowSegment {
  id: string;
  name: string;
  rowCount: number;
  totalSeconds: number;
  /** Titles of its rows in order; an untitled row is "". */
  rowTitles: string[];
  updatedAt: string;
}

interface SegmentRow {
  id: string;
  name: string;
  row_count: number;
  total_seconds: number;
  rows: unknown;
  updated_at: string;
}

/**
 * run_of_show_segments is not in the generated types until the migration is live. This cast
 * covers exactly the one read below; delete it at the next type regeneration.
 */
interface PendingTableClient {
  from(table: "run_of_show_segments"): {
    select(columns: string): {
      eq(column: "org_id", value: string): PromiseLike<{ data: unknown; error: Error | null }>;
    };
  };
}

function rowTitlesOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r) => {
    const title = r !== null && typeof r === "object" ? (r as { title?: unknown }).title : null;
    return typeof title === "string" ? title : "";
  });
}

/** The org's segments, by name (case-insensitive). Readable by editors only (RLS). */
export async function fetchRunOfShowSegments(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<RunOfShowSegment[]> {
  const { data, error } = await (client as unknown as PendingTableClient)
    .from("run_of_show_segments")
    .select("id, name, row_count, total_seconds, rows, updated_at")
    .eq("org_id", args.orgId);
  if (error) throw error;
  return ((data ?? []) as SegmentRow[])
    .map((r) => ({
      id: r.id,
      name: r.name,
      rowCount: r.row_count,
      totalSeconds: r.total_seconds,
      rowTitles: rowTitlesOf(r.rows),
      updatedAt: r.updated_at,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

/** Saves the given rows (kept in sheet order) as a new segment and returns its id. */
export async function saveRunOfShowSegment(
  client: SupabaseClient<Database>,
  args: { sheetId: string; rowIds: string[]; name: string },
): Promise<string> {
  const data = await callPendingRpc(client, "save_run_of_show_segment", {
    p_sheet: args.sheetId,
    p_row_ids: args.rowIds,
    p_name: args.name,
  });
  return data as string;
}

export async function renameRunOfShowSegment(
  client: SupabaseClient<Database>,
  args: { segmentId: string; name: string },
): Promise<void> {
  await callPendingRpc(client, "rename_run_of_show_segment", { p_segment: args.segmentId, p_name: args.name });
}

/** Deletes a segment. Rows inserted from it keep their content; only their tag goes. */
export async function deleteRunOfShowSegment(
  client: SupabaseClient<Database>,
  args: { segmentId: string },
): Promise<void> {
  await callPendingRpc(client, "delete_run_of_show_segment", { p_segment: args.segmentId });
}

/**
 * Copies the segment's rows below `afterRowId` (null appends), all or nothing, and returns
 * how many rows were added. Past the row limit it adds none (run_of_show_row_limit).
 */
export async function insertRunOfShowSegment(
  client: SupabaseClient<Database>,
  args: { sheetId: string; afterRowId: string | null; segmentId: string },
): Promise<number> {
  const data = await callPendingRpc(client, "insert_run_of_show_segment", {
    p_sheet: args.sheetId,
    p_after_row: args.afterRowId,
    p_segment: args.segmentId,
  });
  return typeof data === "number" ? data : 0;
}
