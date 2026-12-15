import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type {
  InsertRunOfShowRowArgs,
  SetRunOfShowCellArgs,
  SetRunOfShowRowKindArgs,
} from "../../supabase/functions/_shared/rows.ts";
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

export type RunOfShowRowWithArtists = RunOfShowRow & { artistIds: string[] };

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
type PendingRpc = "run_of_show_copy_sources" | "copy_run_of_show";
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
}

export async function fetchRunOfShow(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<{ sheet: RunOfShowSheet; rows: RunOfShowRowWithArtists[] } | null> {
  const { data: sheetData, error: sheetErr } = await client
    .from("run_of_show_sheets")
    .select("*")
    .eq("show_date_id", args.showDateId)
    .maybeSingle();
  if (sheetErr) throw sheetErr;
  if (!sheetData) return null;
  const sheet = sheetData as unknown as RunOfShowSheet;

  const { data, error } = await client
    .from("run_of_show_rows")
    .select("*, run_of_show_row_artists(artist_id)")
    .eq("sheet_id", sheet.id)
    .order("position", { ascending: true });
  if (error) throw error;
  const rows = ((data ?? []) as unknown as RowWithArtistLinks[]).map((r) => {
    const { run_of_show_row_artists, ...row } = r;
    return { ...row, artistIds: (run_of_show_row_artists ?? []).map((a) => a.artist_id) };
  });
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

/** Swap one column with its nearest visible neighbour. A no-op at either end. */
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
  city: { id: string; name: string } | null;
}

/** The date behind a run of show page, or null when it does not exist or is not readable. */
export async function fetchRunOfShowDate(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<RunOfShowDate | null> {
  const { data, error } = await client
    .from("show_dates")
    .select(
      "id, date, session_1, session_2, session_3, duration_minutes, venue, show:shows(program, sub_program), city:cities(id, name)",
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
