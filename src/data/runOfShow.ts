import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/**
 * Run of show (cue sheet) data access. Tables and RPCs come from
 * 20261215132624_run_of_show_schema.sql.
 */

export interface RunOfShowColumn {
  key: string;
  label: string;
  width: number;
  visible: boolean;
}

export type RunOfShowRowKind = "item" | "section" | "note";

export interface RunOfShowSheet {
  id: string;
  org_id: string;
  show_date_id: string;
  columns: RunOfShowColumn[];
  copied_from_sheet_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RunOfShowRow {
  id: string;
  org_id: string;
  sheet_id: string;
  position: number;
  kind: RunOfShowRowKind;
  title: string;
  duration_seconds: number | null;
  cells: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface RunOfShowRowArtist {
  id: string;
  org_id: string;
  row_id: string;
  artist_id: string;
  created_at: string;
}

export type RunOfShowRowWithArtists = RunOfShowRow & { artistIds: string[] };

export interface BookedArtist {
  artistId: string;
  name: string;
  status: "soft_booked" | "confirmed";
}

/**
 * The generated Database type does not know the run of show tables or RPCs yet, so the typed
 * client rejects them. This cast goes away when src/integrations/supabase/types.ts is regenerated.
 */
function loose(client: SupabaseClient<Database>): SupabaseClient {
  return client as unknown as SupabaseClient;
}

async function callRpc(
  client: SupabaseClient<Database>,
  fn: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const { data, error } = await loose(client).rpc(fn, args);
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
  const db = loose(client);
  const { data: sheetData, error: sheetErr } = await db
    .from("run_of_show_sheets")
    .select("*")
    .eq("show_date_id", args.showDateId)
    .maybeSingle();
  if (sheetErr) throw sheetErr;
  if (!sheetData) return null;
  const sheet = sheetData as unknown as RunOfShowSheet;

  const { data, error } = await db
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

export async function createRunOfShowSheet(
  client: SupabaseClient<Database>,
  args: { showDateId: string },
): Promise<RunOfShowSheet> {
  const { data, error } = await loose(client)
    .from("run_of_show_sheets")
    .insert({ show_date_id: args.showDateId })
    .select("*")
    .single();
  if (error) throw error;
  return data as unknown as RunOfShowSheet;
}

export async function insertRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { sheetId: string; afterRowId: string | null } & (
    | { kind: "item"; durationSeconds: number }
    | { kind: "section" | "note" }
  ),
): Promise<string> {
  const data = await callRpc(client, "insert_run_of_show_row", {
    p_sheet: args.sheetId,
    p_after_row: args.afterRowId,
    p_kind: args.kind,
    p_duration_seconds: args.kind === "item" ? args.durationSeconds : null,
  });
  return data as string;
}

/** Title and duration only. kind, cells and position have their own RPCs. */
export async function updateRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { rowId: string; patch: { title?: string; duration_seconds?: number } },
): Promise<void> {
  const payload: { title?: string; duration_seconds?: number } = {};
  if (args.patch.title !== undefined) payload.title = args.patch.title;
  if (args.patch.duration_seconds !== undefined) payload.duration_seconds = args.patch.duration_seconds;
  const { error } = await loose(client).from("run_of_show_rows").update(payload).eq("id", args.rowId);
  if (error) throw error;
}

export async function setRunOfShowRowKind(
  client: SupabaseClient<Database>,
  args: { rowId: string; kind: "item"; durationSeconds: number } | { rowId: string; kind: "section" | "note" },
): Promise<void> {
  await callRpc(client, "set_run_of_show_row_kind", {
    p_row: args.rowId,
    p_kind: args.kind,
    p_duration_seconds: args.kind === "item" ? args.durationSeconds : null,
  });
}

export async function setRunOfShowCell(
  client: SupabaseClient<Database>,
  args: { rowId: string; key: string; value: string | null },
): Promise<void> {
  await callRpc(client, "set_run_of_show_cell", { p_row: args.rowId, p_key: args.key, p_value: args.value });
}

export async function deleteRunOfShowRow(
  client: SupabaseClient<Database>,
  args: { rowId: string },
): Promise<void> {
  const { error } = await loose(client).from("run_of_show_rows").delete().eq("id", args.rowId);
  if (error) throw error;
}

export async function reorderRunOfShowRows(
  client: SupabaseClient<Database>,
  args: { sheetId: string; rowIds: string[] },
): Promise<void> {
  await callRpc(client, "reorder_run_of_show_rows", { p_sheet: args.sheetId, p_row_ids: args.rowIds });
}

export async function updateRunOfShowColumn(
  client: SupabaseClient<Database>,
  args: { sheetId: string; key: string; patch: Partial<Omit<RunOfShowColumn, "key">> },
): Promise<void> {
  await callRpc(client, "update_run_of_show_column", { p_sheet: args.sheetId, p_key: args.key, p_patch: args.patch });
}

export async function setRunOfShowColumns(
  client: SupabaseClient<Database>,
  args: { sheetId: string; columns: RunOfShowColumn[] },
): Promise<void> {
  await callRpc(client, "set_run_of_show_columns", { p_sheet: args.sheetId, p_columns: args.columns });
}

export async function setRowArtists(
  client: SupabaseClient<Database>,
  args: { rowId: string; artistIds: string[] },
): Promise<void> {
  await callRpc(client, "set_run_of_show_row_artists", { p_row: args.rowId, p_artist_ids: args.artistIds });
}

interface BookedArtistRow {
  status: "soft_booked" | "confirmed";
  artist_id: string;
  artist: { id: string; name: string } | null;
}

/** Artists booked (soft_booked or confirmed) on the date, by name, for the row artist picker. */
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
  const db = loose(client);
  const { data: sheet, error: sheetErr } = await db
    .from("run_of_show_sheets")
    .select("id")
    .eq("show_date_id", args.showDateId)
    .maybeSingle();
  if (sheetErr) throw sheetErr;
  if (!sheet) return 0;
  const { count, error } = await db
    .from("run_of_show_rows")
    .select("id", { count: "exact", head: true })
    .eq("sheet_id", (sheet as { id: string }).id);
  if (error) throw error;
  return count ?? 0;
}
