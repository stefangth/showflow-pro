import { describe, it, expect, expectTypeOf, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import type { RunOfShowSheet, RunOfShowRow, RunOfShowRowArtist, RunOfShowColumn } from "@/types";
import { createFakeSupabase } from "@/test/supabaseFake";
import { followState, isAbandoned } from "@/lib/runOfShow/live";
import {
  fetchRunOfShow,
  ensureRunOfShowSheet,
  insertRunOfShowRow,
  updateRunOfShowRow,
  setRunOfShowRowKind,
  setRunOfShowCell,
  deleteRunOfShowRow,
  reorderRunOfShowRows,
  updateRunOfShowColumn,
  updateRunOfShowBuiltinColumn,
  addRunOfShowColumn,
  moveRunOfShowColumn,
  removeRunOfShowColumn,
  setRowArtists,
  setRunOfShowRowDuration,
  clearRunOfShow,
  fetchBookedArtistsForDate,
  fetchRunOfShowRowCount,
  fetchRunOfShowArtistNames,
  fetchRunOfShowDate,
  fetchMyBookingStatusOnDate,
  fetchRunOfShowCopySources,
  copyRunOfShow,
  fetchRunOfShowSheetDate,
  fetchRunOfShowShareLinks,
  createRunOfShowShareLink,
  updateRunOfShowShareLink,
  revokeRunOfShowShareLink,
  fetchRunOfShowPublicSnapshot,
  normalisePublicSnapshot,
  publicLiveToState,
  type RunOfShowPublicLive,
  fetchMyRunOfShowDates,
  setRunOfShowRowTimed,
  fetchRunOfShowSheetSummaries,
  RUN_OF_SHOW_SUMMARY_BATCH,
  fetchRunOfShowVersions,
  fetchRunOfShowVersionState,
  saveRunOfShowVersion,
  restoreRunOfShowVersion,
  fetchRunOfShowTemplates,
  saveRunOfShowTemplate,
  updateRunOfShowTemplate,
  setRunOfShowTemplateDefault,
  deleteRunOfShowTemplate,
  fetchRunOfShowTemplateDates,
  copyRunOfShowFromTemplate,
  fetchRunOfShowSegments,
  saveRunOfShowSegment,
  renameRunOfShowSegment,
  deleteRunOfShowSegment,
  insertRunOfShowSegment,
} from "./runOfShow";

const asClient = (f: unknown) => f as never;

describe("fetchRunOfShow", () => {
  it("returns null when no sheet exists", async () => {
    const fake = createFakeSupabase({ run_of_show_sheets: { data: null } });
    expect(await fetchRunOfShow(asClient(fake), { showDateId: "d1" })).toBeNull();
    expect(fake.calls.some((c) => c.table === "run_of_show_rows")).toBe(false);
  });

  it("orders rows by position and attaches artist ids", async () => {
    const fake = createFakeSupabase({
      run_of_show_sheets: { data: { id: "s1", show_date_id: "d1" } },
      run_of_show_rows: {
        data: [
          { id: "r1", position: 0, run_of_show_row_artists: [{ artist_id: "a1" }, { artist_id: "a2" }] },
          { id: "r2", position: 1, run_of_show_row_artists: [] },
        ],
      },
    });
    const res = await fetchRunOfShow(asClient(fake), { showDateId: "d1" });
    expect(res?.sheet.id).toBe("s1");
    expect(res?.rows.map((r) => r.artistIds)).toEqual([["a1", "a2"], []]);
    expect(res?.rows[0]).not.toHaveProperty("run_of_show_row_artists");
    expect(fake.calls).toContainEqual({
      table: "run_of_show_rows", method: "order", args: ["position", { ascending: true }],
    });
    expect(fake.calls).toContainEqual({ table: "run_of_show_rows", method: "eq", args: ["sheet_id", "s1"] });
  });

  it("maps the template and segment provenance columns", async () => {
    const fake = createFakeSupabase({
      run_of_show_sheets: { data: { id: "s1", show_date_id: "d1", copied_from_template_id: "tpl-1" } },
      run_of_show_rows: {
        data: [
          { id: "r1", position: 0, source_segment_id: "seg-1", run_of_show_row_artists: [] },
          { id: "r2", position: 1, run_of_show_row_artists: [] },
        ],
      },
    });
    const res = await fetchRunOfShow(asClient(fake), { showDateId: "d1" });
    expect(res?.sheet.copiedFromTemplateId).toBe("tpl-1");
    expect(res?.sheet).not.toHaveProperty("copied_from_template_id");
    expect(res?.rows.map((r) => r.sourceSegmentId)).toEqual(["seg-1", null]);
    expect(res?.rows[0]).not.toHaveProperty("source_segment_id");
  });

  it("reads a sheet without a template as copiedFromTemplateId null", async () => {
    const fake = createFakeSupabase({
      run_of_show_sheets: { data: { id: "s1", show_date_id: "d1" } },
      run_of_show_rows: { data: [] },
    });
    expect((await fetchRunOfShow(asClient(fake), { showDateId: "d1" }))?.sheet.copiedFromTemplateId).toBeNull();
  });

  it("throws on error", async () => {
    const fake = createFakeSupabase({ run_of_show_sheets: { error: new Error("boom") } });
    await expect(fetchRunOfShow(asClient(fake), { showDateId: "d1" })).rejects.toThrow("boom");
  });
});

describe("ensureRunOfShowSheet", () => {
  it("calls the RPC with the date and language and returns the sheet id", async () => {
    const fake = createFakeSupabase({ "rpc:ensure_run_of_show_sheet": { data: "s1", error: null } });
    const id = await ensureRunOfShowSheet(asClient(fake), { showDateId: "d1", lang: "de" });
    expect(id).toBe("s1");
    expect(fake.calls).toContainEqual({
      table: "rpc:ensure_run_of_show_sheet", method: "rpc", args: [{ p_show_date: "d1", p_lang: "de" }],
    });
  });

  it("throws the client error unchanged", async () => {
    const err = new Error("run_of_show_forbidden");
    const fake = createFakeSupabase({ "rpc:ensure_run_of_show_sheet": { data: null, error: err } });
    await expect(ensureRunOfShowSheet(asClient(fake), { showDateId: "d1", lang: "en" })).rejects.toBe(err);
  });
});

describe("row RPCs", () => {
  it("insertRunOfShowRow calls the RPC and returns the id", async () => {
    const fake = createFakeSupabase({ "rpc:insert_run_of_show_row": { data: "new-id", error: null } });
    const id = await insertRunOfShowRow(asClient(fake), { sheetId: "s1", afterRowId: null, kind: "item", durationSeconds: 90 });
    expect(id).toBe("new-id");
    expect(fake.calls).toContainEqual({
      table: "rpc:insert_run_of_show_row", method: "rpc",
      args: [{ p_sheet: "s1", p_after_row: null, p_kind: "item", p_duration_seconds: 90 }],
    });
  });

  it("insertRunOfShowRow sends a null duration for a section", async () => {
    const fake = createFakeSupabase({ "rpc:insert_run_of_show_row": { data: "x", error: null } });
    await insertRunOfShowRow(asClient(fake), { sheetId: "s1", afterRowId: "r1", kind: "section" });
    expect(fake.calls[0].args[0]).toEqual({ p_sheet: "s1", p_after_row: "r1", p_kind: "section", p_duration_seconds: null });
  });

  it("setRunOfShowRowKind calls the RPC", async () => {
    const fake = createFakeSupabase();
    await setRunOfShowRowKind(asClient(fake), { rowId: "r1", kind: "item", durationSeconds: 60 });
    await setRunOfShowRowKind(asClient(fake), { rowId: "r1", kind: "note" });
    expect(fake.calls.map((c) => c.args[0])).toEqual([
      { p_row: "r1", p_kind: "item", p_duration_seconds: 60 },
      { p_row: "r1", p_kind: "note", p_duration_seconds: null },
    ]);
  });

  it("setRunOfShowCell calls the RPC", async () => {
    const fake = createFakeSupabase();
    await setRunOfShowCell(asClient(fake), { rowId: "r1", key: "lights", value: null });
    expect(fake.calls).toContainEqual({
      table: "rpc:set_run_of_show_cell", method: "rpc", args: [{ p_row: "r1", p_key: "lights", p_value: null }],
    });
  });

  it("reorderRunOfShowRows calls the RPC", async () => {
    const fake = createFakeSupabase();
    await reorderRunOfShowRows(asClient(fake), { sheetId: "s1", rowIds: ["b", "a"] });
    expect(fake.calls[0].args[0]).toEqual({ p_sheet: "s1", p_row_ids: ["b", "a"] });
    expect(fake.calls[0].table).toBe("rpc:reorder_run_of_show_rows");
  });

  it("setRowArtists calls the RPC", async () => {
    const fake = createFakeSupabase();
    await setRowArtists(asClient(fake), { rowId: "r1", artistIds: ["a1"] });
    expect(fake.calls).toContainEqual({
      table: "rpc:set_run_of_show_row_artists", method: "rpc", args: [{ p_row: "r1", p_artist_ids: ["a1"] }],
    });
  });

  it("column RPCs touch one key each and never send a whole column list", async () => {
    const fake = createFakeSupabase({ "rpc:add_run_of_show_column": { data: "col_abcd1234", error: null } });
    await updateRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "k", patch: { width: 120 } });
    const key = await addRunOfShowColumn(asClient(fake), { sheetId: "s1", label: "Pyro" });
    await moveRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "k", dir: -1 });
    await removeRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "k" });
    expect(key).toBe("col_abcd1234");
    expect(fake.calls.map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc:update_run_of_show_column", { p_sheet: "s1", p_key: "k", p_patch: { width: 120 } }],
      ["rpc:add_run_of_show_column", { p_sheet: "s1", p_label: "Pyro" }],
      ["rpc:move_run_of_show_column", { p_sheet: "s1", p_key: "k", p_dir: -1 }],
      ["rpc:remove_run_of_show_column", { p_sheet: "s1", p_key: "k" }],
    ]);
  });

  it("updateRunOfShowBuiltinColumn sends p_sheet, p_key, p_patch", async () => {
    const fake = createFakeSupabase();
    await updateRunOfShowBuiltinColumn(asClient(fake), { sheetId: "s1", key: "title", patch: { label: "Cue" } });
    await updateRunOfShowBuiltinColumn(asClient(fake), { sheetId: "s1", key: "time", patch: { label: null } });
    await updateRunOfShowBuiltinColumn(asClient(fake), { sheetId: "s1", key: "artists", patch: { visible: false, width: 200 } });
    expect(fake.calls.map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc:update_run_of_show_builtin_column", { p_sheet: "s1", p_key: "title", p_patch: { label: "Cue" } }],
      ["rpc:update_run_of_show_builtin_column", { p_sheet: "s1", p_key: "time", p_patch: { label: null } }],
      [
        "rpc:update_run_of_show_builtin_column",
        { p_sheet: "s1", p_key: "artists", p_patch: { visible: false, width: 200 } },
      ],
    ]);
  });

  it("updateRunOfShowBuiltinColumn throws the RPC error", async () => {
    const err = new Error("run_of_show_sheets_one_visible");
    const fake = createFakeSupabase({ "rpc:update_run_of_show_builtin_column": { data: null, error: err } });
    await expect(
      updateRunOfShowBuiltinColumn(asClient(fake), { sheetId: "s1", key: "title", patch: { visible: false } }),
    ).rejects.toBe(err);
  });

  it("moveRunOfShowColumn accepts a built-in key", async () => {
    const fake = createFakeSupabase();
    await moveRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "title", dir: 1 });
    expect(fake.calls.map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc:move_run_of_show_column", { p_sheet: "s1", p_key: "title", p_dir: 1 }],
    ]);
  });

  it("column RPC errors are thrown", async () => {
    const err = new Error("run_of_show_unknown_column");
    const fake = createFakeSupabase({ "rpc:remove_run_of_show_column": { data: null, error: err } });
    await expect(removeRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "k" })).rejects.toBe(err);
  });

  it("throws RPC errors instead of swallowing them", async () => {
    const fake = createFakeSupabase({ "rpc:set_run_of_show_cell": { data: null, error: new Error("denied") } });
    await expect(setRunOfShowCell(asClient(fake), { rowId: "r", key: "k", value: "v" })).rejects.toThrow("denied");
  });
});

describe("updateRunOfShowRow / deleteRunOfShowRow", () => {
  it("sends only the title, never duration, kind, cells or position", async () => {
    const fake = createFakeSupabase();
    await updateRunOfShowRow(asClient(fake), {
      rowId: "r1",
      patch: { title: "Opening", duration_seconds: 30, cells: {}, position: 4, kind: "note" } as never,
    });
    const upd = fake.calls.find((c) => c.method === "update");
    expect(upd?.args[0]).toEqual({ title: "Opening" });
    expect(fake.calls).toContainEqual({ table: "run_of_show_rows", method: "eq", args: ["id", "r1"] });
  });

  it("makes no call for an empty patch", async () => {
    const fake = createFakeSupabase();
    await updateRunOfShowRow(asClient(fake), { rowId: "r1", patch: {} });
    await updateRunOfShowRow(asClient(fake), { rowId: "r1", patch: { duration_seconds: 30 } as never });
    expect(fake.calls).toEqual([]);
  });

  it("throws on error", async () => {
    const fake = createFakeSupabase({ run_of_show_rows: { error: new Error("nope") } });
    await expect(updateRunOfShowRow(asClient(fake), { rowId: "r", patch: { title: "x" } })).rejects.toThrow("nope");
    await expect(deleteRunOfShowRow(asClient(fake), { rowId: "r" })).rejects.toThrow("nope");
  });

  it("deletes by id", async () => {
    const fake = createFakeSupabase();
    await deleteRunOfShowRow(asClient(fake), { rowId: "r1" });
    expect(fake.calls.map((c) => c.method)).toEqual(["from", "delete", "eq"]);
  });
});

describe("setRunOfShowRowDuration / clearRunOfShow", () => {
  it("sends the duration through set_run_of_show_row_duration", async () => {
    const fake = createFakeSupabase();
    await setRunOfShowRowDuration(asClient(fake), { rowId: "r1", durationSeconds: 45 });
    expect(fake.calls).toContainEqual({
      table: "rpc:set_run_of_show_row_duration", method: "rpc", args: [{ p_row: "r1", p_duration_seconds: 45 }],
    });
    expect(fake.calls.some((c) => c.method === "update")).toBe(false);
  });

  it("throws the duration RPC error", async () => {
    const fake = createFakeSupabase({
      "rpc:set_run_of_show_row_duration": { data: null, error: new Error("run_of_show_duration_not_item") },
    });
    await expect(setRunOfShowRowDuration(asClient(fake), { rowId: "r1", durationSeconds: 1 }))
      .rejects.toThrow("run_of_show_duration_not_item");
  });

  it("clears a sheet through clear_run_of_show and returns the deleted count", async () => {
    const fake = createFakeSupabase({ "rpc:clear_run_of_show": { data: 7, error: null } });
    expect(await clearRunOfShow(asClient(fake), { sheetId: "s1" })).toBe(7);
    expect(fake.calls).toContainEqual({ table: "rpc:clear_run_of_show", method: "rpc", args: [{ p_sheet: "s1" }] });
  });

  it("never deletes the sheet row itself", async () => {
    const fake = createFakeSupabase({ "rpc:clear_run_of_show": { data: 0, error: null } });
    await clearRunOfShow(asClient(fake), { sheetId: "s1" });
    expect(fake.calls.some((c) => c.method === "delete")).toBe(false);
  });
});

describe("run of show types follow the generated schema", () => {
  type Tables = Database["public"]["Tables"];
  it("derives the rows from the generated types, narrowing only columns, cells and kind", () => {
    expectTypeOf<RunOfShowSheet["columns"]>().toEqualTypeOf<RunOfShowColumn[]>();
    expectTypeOf<RunOfShowSheet["show_date_id"]>().toEqualTypeOf<Tables["run_of_show_sheets"]["Row"]["show_date_id"]>();
    expectTypeOf<RunOfShowSheet["copied_from_sheet_id"]>()
      .toEqualTypeOf<Tables["run_of_show_sheets"]["Row"]["copied_from_sheet_id"]>();
    expectTypeOf<RunOfShowRow["cells"]>().toEqualTypeOf<Record<string, string>>();
    expectTypeOf<RunOfShowRow["kind"]>().toEqualTypeOf<"item" | "section" | "note">();
    expectTypeOf<RunOfShowRow["duration_seconds"]>()
      .toEqualTypeOf<Tables["run_of_show_rows"]["Row"]["duration_seconds"]>();
    expectTypeOf<RunOfShowRowArtist>().toEqualTypeOf<Tables["run_of_show_row_artists"]["Row"]>();
  });
});

describe("fetchBookedArtistsForDate", () => {
  it("filters to soft_booked and confirmed and maps names", async () => {
    const fake = createFakeSupabase({
      bookings: {
        data: [
          { status: "confirmed", artist_id: "a1", artist: { id: "a1", name: "Zed" } },
          { status: "soft_booked", artist_id: "a2", artist: { id: "a2", name: "Amy" } },
          { status: "soft_booked", artist_id: "a3", artist: null },
        ],
      },
    });
    const res = await fetchBookedArtistsForDate(asClient(fake), { showDateId: "d1" });
    expect(fake.calls).toContainEqual({ table: "bookings", method: "in", args: ["status", ["soft_booked", "confirmed"]] });
    expect(fake.calls).toContainEqual({ table: "bookings", method: "eq", args: ["show_date_id", "d1"] });
    expect(res).toEqual([
      { artistId: "a2", name: "Amy", status: "soft_booked" },
      { artistId: "a1", name: "Zed", status: "confirmed" },
    ]);
  });
});

describe("fetchRunOfShowRowCount", () => {
  it("returns 0 without a sheet", async () => {
    const fake = createFakeSupabase({ run_of_show_sheets: { data: null } });
    expect(await fetchRunOfShowRowCount(asClient(fake), { showDateId: "d1" })).toBe(0);
  });

  it("returns the head count of rows", async () => {
    const fake = createFakeSupabase({
      run_of_show_sheets: { data: { id: "s1" } },
      run_of_show_rows: { data: null, count: 4 },
    });
    expect(await fetchRunOfShowRowCount(asClient(fake), { showDateId: "d1" })).toBe(4);
  });
});

describe("fetchRunOfShowArtistNames", () => {
  it("calls the run_of_show_artist_names RPC and returns its rows", async () => {
    const rows = [{ artist_id: "a1", name: "Ada" }];
    const fake = createFakeSupabase({ "rpc:run_of_show_artist_names": { data: rows, error: null } });
    expect(await fetchRunOfShowArtistNames(asClient(fake), { sheetId: "s1" })).toEqual(rows);
    expect(fake.calls[0]).toMatchObject({ table: "rpc:run_of_show_artist_names", args: [{ p_sheet: "s1" }] });
  });
  it("returns an empty list for null data and throws on error", async () => {
    const empty = createFakeSupabase({ "rpc:run_of_show_artist_names": { data: null, error: null } });
    expect(await fetchRunOfShowArtistNames(asClient(empty), { sheetId: "s1" })).toEqual([]);
    const err = new Error("x");
    const bad = createFakeSupabase({ "rpc:run_of_show_artist_names": { data: null, error: err } });
    await expect(fetchRunOfShowArtistNames(asClient(bad), { sheetId: "s1" })).rejects.toBe(err);
  });
});

describe("fetchRunOfShowDate", () => {
  it("returns the date with its show and city", async () => {
    const row = { id: "d1", date: "2026-03-14", venue: "Hall", show: { program: "Gala", sub_program: null }, city: null };
    const fake = createFakeSupabase({ show_dates: { data: row } });
    expect(await fetchRunOfShowDate(asClient(fake), { showDateId: "d1" })).toEqual(row);
  });

  it("returns null when the date is missing or unreadable", async () => {
    const fake = createFakeSupabase({ show_dates: { data: null } });
    expect(await fetchRunOfShowDate(asClient(fake), { showDateId: "d1" })).toBeNull();
  });

  it("selects the show id, which the show's default template needs", async () => {
    const fake = createFakeSupabase({ show_dates: { data: null } });
    await fetchRunOfShowDate(asClient(fake), { showDateId: "d1" });
    const select = fake.calls.find((c) => c.table === "show_dates" && c.method === "select");
    expect(String(select?.args[0]).split(",").map((s) => s.trim())).toContain("show_id");
  });
});

describe("fetchMyBookingStatusOnDate", () => {
  it("returns the status of the artist's active booking", async () => {
    const fake = createFakeSupabase({ bookings: { data: [{ status: "confirmed" }] } });
    expect(await fetchMyBookingStatusOnDate(asClient(fake), { showDateId: "d1", artistId: "a1" })).toBe("confirmed");
  });

  it("returns null when the artist has no active booking", async () => {
    const fake = createFakeSupabase({ bookings: { data: [] } });
    expect(await fetchMyBookingStatusOnDate(asClient(fake), { showDateId: "d1", artistId: "a1" })).toBeNull();
  });
});

describe("fetchRunOfShowCopySources", () => {
  it("calls the RPC and maps snake_case to the interface", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_copy_sources": {
        data: [
          { sheet_id: "s1", show_date_id: "d1", date: "2026-03-07", venue: "Hall", status: "open", row_count: 4, suggested: true },
          { sheet_id: "s2", show_date_id: "d2", date: "2026-03-01", venue: null, status: "cancelled", row_count: 2, suggested: false },
        ],
        error: null,
      },
    });
    const out = await fetchRunOfShowCopySources(asClient(fake), { showDateId: "t1" });
    expect(fake.calls).toContainEqual({
      table: "rpc:run_of_show_copy_sources", method: "rpc", args: [{ p_show_date: "t1" }],
    });
    expect(out).toEqual([
      { sheetId: "s1", showDateId: "d1", date: "2026-03-07", venue: "Hall", status: "open", rowCount: 4, suggested: true },
      { sheetId: "s2", showDateId: "d2", date: "2026-03-01", venue: null, status: "cancelled", rowCount: 2, suggested: false },
    ]);
  });

  it("returns [] for no data", async () => {
    const fake = createFakeSupabase({ "rpc:run_of_show_copy_sources": { data: null, error: null } });
    expect(await fetchRunOfShowCopySources(asClient(fake), { showDateId: "t1" })).toEqual([]);
  });

  it("throws the client error unchanged", async () => {
    const err = new Error("boom");
    const fake = createFakeSupabase({ "rpc:run_of_show_copy_sources": { data: null, error: err } });
    await expect(fetchRunOfShowCopySources(asClient(fake), { showDateId: "t1" })).rejects.toBe(err);
  });
});

describe("copyRunOfShow", () => {
  it("calls the RPC with the replace flag and returns the target sheet id", async () => {
    const fake = createFakeSupabase({ "rpc:copy_run_of_show": { data: "target-sheet", error: null } });
    const id = await copyRunOfShow(asClient(fake), { showDateId: "t1", sourceSheetId: "s1", replace: true });
    expect(id).toBe("target-sheet");
    expect(fake.calls).toContainEqual({
      table: "rpc:copy_run_of_show", method: "rpc",
      args: [{ p_show_date: "t1", p_source_sheet: "s1", p_replace: true }],
    });
  });

  it("throws the client error unchanged", async () => {
    const err = { message: "run_of_show_copy_target_not_empty", code: "22023" };
    const fake = createFakeSupabase({ "rpc:copy_run_of_show": { data: null, error: err } });
    await expect(
      copyRunOfShow(asClient(fake), { showDateId: "t1", sourceSheetId: "s1", replace: false }),
    ).rejects.toBe(err);
  });
});

describe("fetchRunOfShowSheetDate", () => {
  it("reads the sheet by id with the embedded show date", async () => {
    const fake = createFakeSupabase({ run_of_show_sheets: { data: { id: "s1", show_dates: { date: "2026-03-07" } } } });
    expect(await fetchRunOfShowSheetDate(asClient(fake), { sheetId: "s1" })).toEqual({ date: "2026-03-07" });
    const sel = fake.calls.find((c) => c.table === "run_of_show_sheets" && c.method === "select");
    expect(String(sel?.args[0])).toContain("show_dates(date)");
    expect(fake.calls).toContainEqual(expect.objectContaining({ table: "run_of_show_sheets", method: "eq", args: ["id", "s1"] }));
  });

  it("returns null when the sheet is gone or the date is not embedded", async () => {
    expect(await fetchRunOfShowSheetDate(asClient(createFakeSupabase({ run_of_show_sheets: { data: null } })), { sheetId: "s1" })).toBeNull();
    const noDate = createFakeSupabase({ run_of_show_sheets: { data: { id: "s1", show_dates: null } } });
    expect(await fetchRunOfShowSheetDate(asClient(noDate), { sheetId: "s1" })).toBeNull();
  });

  it("throws the client error unchanged", async () => {
    const err = new Error("boom");
    const fake = createFakeSupabase({ run_of_show_sheets: { data: null, error: err } });
    await expect(fetchRunOfShowSheetDate(asClient(fake), { sheetId: "s1" })).rejects.toBe(err);
  });
});

describe("share links", () => {
  const httpError = (body: unknown, status = 400) => ({
    context: { status, json: async () => body },
  });

  it("lists active links of a sheet, newest first, camel-cased", async () => {
    const fake = createFakeSupabase({
      run_of_show_share_links: {
        data: [
          {
            id: "l1",
            name: "Lighting desk",
            columns: ["title", "light"],
            kind: "sheet",
            expires_at: "2026-12-21T22:59:59Z",
            created_at: "2026-12-15T10:00:00Z",
          },
        ],
      },
    });
    const now = new Date("2026-12-16T08:00:00Z");
    const links = await fetchRunOfShowShareLinks(asClient(fake), { sheetId: "s1", now });
    expect(links).toEqual([
      {
        id: "l1",
        name: "Lighting desk",
        columns: ["title", "light"],
        kind: "sheet",
        expiresAt: "2026-12-21T22:59:59Z",
        createdAt: "2026-12-15T10:00:00Z",
      },
    ]);
    const forTable = fake.calls.filter((c) => c.table === "run_of_show_share_links");
    expect(forTable).toContainEqual({ table: "run_of_show_share_links", method: "eq", args: ["sheet_id", "s1"] });
    expect(forTable).toContainEqual({ table: "run_of_show_share_links", method: "is", args: ["revoked_at", null] });
    expect(forTable).toContainEqual({
      table: "run_of_show_share_links",
      method: "gt",
      args: ["expires_at", "2026-12-16T08:00:00.000Z"],
    });
    expect(forTable).toContainEqual({
      table: "run_of_show_share_links",
      method: "order",
      args: ["created_at", { ascending: false }],
    });
  });

  it("selects id, name, columns, kind, expires_at, created_at and never token or token_hash", async () => {
    const fake = createFakeSupabase({ run_of_show_share_links: { data: [] } });
    await fetchRunOfShowShareLinks(asClient(fake), { sheetId: "s1" });
    const select = fake.calls.find((c) => c.table === "run_of_show_share_links" && c.method === "select");
    expect(select?.args[0]).toBe("id, name, columns, kind, expires_at, created_at");
    expect(String(select?.args[0])).not.toMatch(/token/);
  });

  it("reads a missing name as null and bad columns as just title", async () => {
    const fake = createFakeSupabase({
      run_of_show_share_links: {
        data: [{ id: "l1", columns: null, kind: "sheet", expires_at: "x", created_at: "y" }],
      },
    });
    const [link] = await fetchRunOfShowShareLinks(asClient(fake), { sheetId: "s1" });
    expect(link).toEqual({ id: "l1", name: null, columns: ["title"], kind: "sheet", expiresAt: "x", createdAt: "y" });
    expect(link).not.toHaveProperty("token");
  });

  it("throws the database error when listing fails", async () => {
    const fake = createFakeSupabase({ run_of_show_share_links: { data: null, error: new Error("boom") } });
    await expect(fetchRunOfShowShareLinks(asClient(fake), { sheetId: "s1" })).rejects.toThrow("boom");
  });

  it("sends name, columns and kind sheet and returns the token", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": {
        data: {
          ok: true,
          link: {
            id: "l1",
            token: "abc",
            name: "Lighting desk",
            columns: ["title", "light"],
            kind: "sheet",
            expires_at: "2026-12-21T22:59:59Z",
          },
        },
        error: null,
      },
    });
    const link = await createRunOfShowShareLink(asClient(fake), {
      sheetId: "s1",
      expiresOn: "2026-12-21",
      name: "Lighting desk",
      columns: ["title", "light"],
    });
    expect(fake.calls).toContainEqual({
      table: "fn:run-of-show-ops",
      method: "invoke",
      args: [
        {
          action: "link_create",
          sheet_id: "s1",
          expires_on: "2026-12-21",
          name: "Lighting desk",
          columns: ["title", "light"],
          kind: "sheet",
        },
      ],
    });
    expect(link).toMatchObject({
      id: "l1",
      token: "abc",
      name: "Lighting desk",
      columns: ["title", "light"],
      kind: "sheet",
      expiresAt: "2026-12-21T22:59:59Z",
    });
    expect(typeof link.createdAt).toBe("string");
  });

  it("sends a null expiry and null name and leaves columns to the server when none are given", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": { data: { ok: true, link: { id: "l1", token: "abc", expires_at: "x" } }, error: null },
    });
    const link = await createRunOfShowShareLink(asClient(fake), { sheetId: "s1" });
    expect(fake.calls[0].args).toEqual([
      { action: "link_create", sheet_id: "s1", expires_on: null, name: null, kind: "sheet" },
    ]);
    // An answer without name, columns or kind reads as an unnamed title-only sheet link.
    expect(link).toMatchObject({ name: null, columns: ["title"], kind: "sheet" });
  });

  it("sends kind timer and no columns for a timer link", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": {
        data: { ok: true, link: { id: "l2", token: "tt", name: null, columns: ["title"], kind: "timer", expires_at: "x" } },
        error: null,
      },
    });
    const link = await createRunOfShowShareLink(asClient(fake), { sheetId: "s1", kind: "timer", columns: ["title", "light"] });
    expect(fake.calls[0].args).toEqual([
      { action: "link_create", sheet_id: "s1", expires_on: null, name: null, kind: "timer" },
    ]);
    expect(link).toMatchObject({ kind: "timer", columns: ["title"], token: "tt" });
  });

  it("sends kind sheet when the kind is given as sheet", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": { data: { ok: true, link: { id: "l1", token: "abc", expires_at: "x" } }, error: null },
    });
    await createRunOfShowShareLink(asClient(fake), { sheetId: "s1", kind: "sheet", columns: ["title"] });
    expect(fake.calls[0].args).toEqual([
      { action: "link_create", sheet_id: "s1", expires_on: null, name: null, kind: "sheet", columns: ["title"] },
    ]);
  });

  it("throws when the create answer carries no link or no token", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": { data: { ok: true, link: { id: "l1", expires_at: "x" } }, error: null },
    });
    await expect(createRunOfShowShareLink(asClient(fake), { sheetId: "s1" })).rejects.toThrow("run_of_show_ops_failed");
  });

  it("updateRunOfShowShareLink sends link_update with link_id, name, columns", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": {
        data: {
          ok: true,
          link: { id: "l1", name: "Sound", columns: ["title", "sound"], kind: "sheet", expires_at: "2026-12-21T22:59:59Z" },
        },
        error: null,
      },
    });
    const link = await updateRunOfShowShareLink(asClient(fake), {
      linkId: "l1",
      name: "Sound",
      columns: ["title", "sound"],
    });
    expect(fake.calls).toContainEqual({
      table: "fn:run-of-show-ops",
      method: "invoke",
      args: [{ action: "link_update", link_id: "l1", name: "Sound", columns: ["title", "sound"] }],
    });
    expect(link).toEqual({
      id: "l1",
      name: "Sound",
      columns: ["title", "sound"],
      kind: "sheet",
      expiresAt: "2026-12-21T22:59:59Z",
      createdAt: expect.any(String),
    });
    expect(link).not.toHaveProperty("token");
  });

  it("updateRunOfShowShareLink sends only the fields given", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": {
        data: { ok: true, link: { id: "l1", name: null, columns: ["title"], kind: "sheet", expires_at: "x" } },
        error: null,
      },
    });
    await updateRunOfShowShareLink(asClient(fake), { linkId: "l1", columns: ["title"] });
    expect(fake.calls[0].args).toEqual([{ action: "link_update", link_id: "l1", columns: ["title"] }]);
  });

  it.each(["link_inactive", "invalid_columns", "invalid_name", "invalid_kind"])(
    "updateRunOfShowShareLink rethrows the ops code %s",
    async (code) => {
      const fake = createFakeSupabase({
        "fn:run-of-show-ops": { data: null, error: httpError({ error: code }, code === "link_inactive" ? 409 : 400) },
      });
      await expect(updateRunOfShowShareLink(asClient(fake), { linkId: "l1", columns: ["title"] })).rejects.toThrow(code);
    },
  );

  it("rethrows the ops error code from the response body", async () => {
    const fake = createFakeSupabase({
      "fn:run-of-show-ops": { data: null, error: httpError({ error: "too_many_links" }, 409) },
    });
    await expect(createRunOfShowShareLink(asClient(fake), { sheetId: "s1" })).rejects.toThrow("too_many_links");
  });

  it("revokes a link and surfaces errors the same way", async () => {
    const ok = createFakeSupabase({ "fn:run-of-show-ops": { data: { ok: true }, error: null } });
    await revokeRunOfShowShareLink(asClient(ok), { linkId: "l1" });
    expect(ok.calls).toContainEqual({
      table: "fn:run-of-show-ops",
      method: "invoke",
      args: [{ action: "link_revoke", link_id: "l1" }],
    });
    const bad = createFakeSupabase({ "fn:run-of-show-ops": { data: null, error: httpError({ error: "Forbidden" }, 403) } });
    await expect(revokeRunOfShowShareLink(asClient(bad), { linkId: "l1" })).rejects.toThrow("Forbidden");
  });

  describe("fetchRunOfShowPublicSnapshot", () => {
    type Invoke = (name: string, opts?: { method?: string }) => Promise<{ data: unknown; error: unknown }>;
    const stub = (answer: { data: unknown; error: unknown }) => {
      const invoke = vi.fn<Invoke>(async () => answer);
      return { client: { functions: { invoke } }, invoke };
    };

    it("GETs the function with the encoded token and no body", async () => {
      const { client, invoke } = stub({ data: { ok: true, snapshot: SHEET_V4 }, error: null });
      const res = await fetchRunOfShowPublicSnapshot(asClient(client), { token: "a b/c" });
      expect(invoke).toHaveBeenCalledWith("run-of-show-view?token=a%20b%2Fc", { method: "GET" });
      expect(res).toEqual({ ok: true, snapshot: SHEET_V4 });
    });

    it("reads Retry-After from a 429 into retryAfterSeconds", async () => {
      const headers = new Headers({ "Retry-After": "60" });
      const { client } = stub({
        data: null,
        error: { context: { status: 429, headers, json: async () => ({ ok: false, reason: "rate_limited" }) } },
      });
      expect(await fetchRunOfShowPublicSnapshot(asClient(client), { token: "t" })).toEqual({
        ok: false,
        reason: "rate_limited",
        retryAfterSeconds: 60,
      });
    });

    it("leaves retryAfterSeconds out when the 429 carries no readable Retry-After", async () => {
      const { client } = stub({
        data: null,
        error: { context: { status: 429, headers: new Headers(), json: async () => ({ ok: false, reason: "rate_limited" }) } },
      });
      expect(await fetchRunOfShowPublicSnapshot(asClient(client), { token: "t" })).toEqual({ ok: false, reason: "rate_limited" });
    });

    it("normalises a cached v3 body (no kind) to an idle sheet in the workspace default zone", async () => {
      const v3 = { ...SHEET_V4 } as Record<string, unknown>;
      delete v3.kind;
      delete v3.timeZone;
      delete v3.live;
      const { client } = stub({ data: { ok: true, snapshot: v3 }, error: null });
      const res = await fetchRunOfShowPublicSnapshot(asClient(client), { token: "t" });
      if (!res.ok || res.snapshot.kind !== "sheet") throw new Error("expected a sheet");
      expect(res.snapshot.kind).toBe("sheet");
      expect(res.snapshot.timeZone).toBe("Europe/Berlin");
      expect(res.snapshot.live.state).toBe("idle");
      expect(res.snapshot.live.currentPosition).toBeNull();
      expect(res.snapshot.live.serverNow).toBeNull();
      expect(res.snapshot.rows).toEqual(SHEET_V4.rows);
    });

    it("passes a timer body through", async () => {
      const { client } = stub({ data: { ok: true, snapshot: TIMER_V4 }, error: null });
      expect(await fetchRunOfShowPublicSnapshot(asClient(client), { token: "t" })).toEqual({ ok: true, snapshot: TIMER_V4 });
    });

    it.each([
      [404, "not_found"],
      [410, "revoked"],
      [410, "expired"],
      [429, "rate_limited"],
    ])("unwraps a %i %s refusal", async (status, reason) => {
      const { client } = stub({ data: null, error: httpError({ ok: false, reason }, status) });
      expect(await fetchRunOfShowPublicSnapshot(asClient(client), { token: "t" })).toEqual({ ok: false, reason });
    });

    it("throws for any other failure", async () => {
      const bad = new Error("down");
      const a = stub({ data: null, error: bad });
      await expect(fetchRunOfShowPublicSnapshot(asClient(a.client), { token: "t" })).rejects.toBe(bad);
      const b = stub({ data: null, error: httpError({ ok: false, reason: "bad_request" }, 400) });
      await expect(fetchRunOfShowPublicSnapshot(asClient(b.client), { token: "t" })).rejects.toBeDefined();
      const c = stub({ data: null, error: httpError({ ok: false, reason: "error" }, 500) });
      await expect(fetchRunOfShowPublicSnapshot(asClient(c.client), { token: "t" })).rejects.toBeDefined();
    });
  });

  describe("normalisePublicSnapshot", () => {
    it("reads an unknown live state or missing fields as idle with nulls", () => {
      const snap = normalisePublicSnapshot(
        { ...SHEET_V4, live: { state: "bogus", serverNow: "2026-12-20T19:00:00.000Z" } },
      );
      expect(snap.live).toEqual({
        state: "idle",
        currentPosition: null,
        currentStartedAt: null,
        pausedAt: null,
        pausedSeconds: null,
        showStartedAt: null,
        plannedStartAt: null,
        plannedEndAt: null,
        endedAt: null,
        serverNow: "2026-12-20T19:00:00.000Z",
      });
    });

    it("marks the server clock unknown for a v3 body, never its updatedAt", () => {
      const v3 = { ...SHEET_V4, updatedAt: "2026-12-20T09:00:00.000Z" } as Record<string, unknown>;
      delete v3.live;
      const snap = normalisePublicSnapshot(v3);
      expect(snap.live.state).toBe("idle");
      expect(snap.live.serverNow).toBeNull();
    });
  });

  describe("publicLiveToState", () => {
    it("maps the public block to a live state with p<position> as the current row", () => {
      expect(publicLiveToState(LIVE_BLOCK)).toEqual({
        sheetId: "",
        state: "live",
        currentRowId: "p3",
        currentStartedAt: "2026-12-20T19:40:00.000Z",
        pausedAt: null,
        pausedSeconds: 30,
        showStartedAt: "2026-12-20T19:30:00.000Z",
        plannedStartAt: "2026-12-20T19:30:00.000Z",
        endedAt: null,
        callerUserId: null,
        stepSeq: 0,
        keepTimes: false,
        runId: null,
        session: null,
        lastActivityAt: "2026-12-20T19:45:00.000Z",
        updatedAt: null,
        callerName: null,
      });
    });

    it("never reads a run the server reported live as abandoned (serverNow stands in for the last activity)", () => {
      const s = publicLiveToState(LIVE_BLOCK);
      const serverNow = Date.parse(LIVE_BLOCK.serverNow);
      expect(isAbandoned(s, serverNow)).toBe(false);
      expect(followState(s, serverNow + 60_000).state).toBe("live");
    });

    it("has no current row without a position and reads a null pausedSeconds as 0", () => {
      const s = publicLiveToState({ ...LIVE_BLOCK, currentPosition: null, pausedSeconds: null });
      expect(s.currentRowId).toBeNull();
      expect(s.pausedSeconds).toBe(0);
    });
  });
});

const LIVE_BLOCK: RunOfShowPublicLive = {
  state: "live",
  currentPosition: 3,
  currentStartedAt: "2026-12-20T19:40:00.000Z",
  pausedAt: null,
  pausedSeconds: 30,
  showStartedAt: "2026-12-20T19:30:00.000Z",
  plannedStartAt: "2026-12-20T19:30:00.000Z",
  plannedEndAt: "2026-12-20T21:45:00.000Z",
  endedAt: null,
  serverNow: "2026-12-20T19:45:00.000Z",
};

const SHEET_V4 = {
  kind: "sheet" as const,
  show: { program: "Revue", subProgram: null },
  date: "2026-12-20",
  timeZone: "Europe/London",
  venue: "Hall",
  sessions: [{ number: 1 as const, start: "19:30:00" }],
  columns: [{ key: "title", kind: "title" as const, label: null, width: 240 }],
  rows: [{ position: 1, kind: "item" as const, title: "Opening", durationSeconds: 300, timed: true, cells: {} }],
  live: LIVE_BLOCK,
  updatedAt: "2026-12-20T10:00:00.000Z",
  orgKind: "production" as const,
  allowGerman: false,
};

const TIMER_V4 = {
  kind: "timer" as const,
  show: { program: "Revue", subProgram: null },
  date: "2026-12-20",
  timeZone: "Europe/London",
  sessions: [{ number: 1 as const, start: "19:30:00" }],
  plannedMinutes: 135,
  rows: [{ position: 1, title: "Opening", durationSeconds: 300 }],
  live: LIVE_BLOCK,
  updatedAt: "2026-12-20T10:00:00.000Z",
  orgKind: "production" as const,
  allowGerman: false,
};

describe("fetchMyRunOfShowDates", () => {
  const sd = (id: string, date: string, session_1: string | null = "19:30:00") => ({
    id, date, session_1, session_2: null, session_3: null, duration_minutes: 120, venue: "Hall", show: { program: "Revue", sub_program: null },
  });

  it("returns upcoming booked dates with a non-empty sheet, soonest first, rows in order", async () => {
    const fake = createFakeSupabase({
      bookings: {
        data: [
          { status: "confirmed", show_date: sd("d2", "2026-12-20") },
          { status: "soft_booked", show_date: sd("d1", "2026-12-19") },
          { status: "confirmed", show_date: sd("past", "2026-12-01") },
          { status: "confirmed", show_date: sd("empty", "2026-12-21") },
          { status: "confirmed", show_date: sd("nosheet", "2026-12-22") },
          { status: "confirmed", show_date: null },
        ],
      },
      run_of_show_sheets: {
        data: [
          { id: "s1", show_date_id: "d1", updated_at: "2026-12-15T10:00:00Z" },
          { id: "s2", show_date_id: "d2", updated_at: "2026-12-15T11:00:00Z" },
          { id: "s3", show_date_id: "empty", updated_at: "2026-12-15T11:00:00Z" },
          { id: "sp", show_date_id: "past", updated_at: "2026-12-15T11:00:00Z" },
        ],
      },
      run_of_show_rows: {
        data: [
          { id: "r2", sheet_id: "s1", position: 1, run_of_show_row_artists: [] },
          { id: "r1", sheet_id: "s1", position: 0, run_of_show_row_artists: [{ artist_id: "me" }] },
          { id: "r3", sheet_id: "s2", position: 0, run_of_show_row_artists: null },
        ],
      },
    });
    const res = await fetchMyRunOfShowDates(asClient(fake), { artistId: "me", fromDate: "2026-12-15" });
    expect(res.map((d) => d.showDateId)).toEqual(["d1", "d2"]);
    expect(res[0].bookingStatus).toBe("soft_booked");
    expect(res[0].sheet).toEqual({ id: "s1", updated_at: "2026-12-15T10:00:00Z" });
    expect(res[0].rows.map((r) => r.id)).toEqual(["r1", "r2"]);
    expect(res[0].rows[0].artistIds).toEqual(["me"]);
    expect(res[1].rows[0].artistIds).toEqual([]);
    expect(fake.calls).toContainEqual({ table: "bookings", method: "eq", args: ["artist_id", "me"] });
    expect(fake.calls).toContainEqual({ table: "bookings", method: "in", args: ["status", ["soft_booked", "confirmed"]] });
    const sheetIn = fake.calls.find((c) => c.table === "run_of_show_sheets" && c.method === "in");
    expect(sheetIn?.args[1]).not.toContain("past");
  });

  it("skips the sheet and row reads when nothing is booked ahead", async () => {
    const fake = createFakeSupabase({ bookings: { data: [{ status: "confirmed", show_date: sd("past", "2026-01-01") }] } });
    expect(await fetchMyRunOfShowDates(asClient(fake), { artistId: "me", fromDate: "2026-12-15" })).toEqual([]);
    expect(fake.calls.some((c) => c.table === "run_of_show_sheets")).toBe(false);
  });

  it("throws the booking read error", async () => {
    const fake = createFakeSupabase({ bookings: { data: null, error: new Error("boom") } });
    await expect(fetchMyRunOfShowDates(asClient(fake), { artistId: "me", fromDate: "2026-12-15" })).rejects.toThrow("boom");
  });
});

describe("setRunOfShowRowTimed", () => {
  it("sends the flag through set_run_of_show_row_timed", async () => {
    const fake = createFakeSupabase();
    await setRunOfShowRowTimed(asClient(fake), { rowId: "r1", timed: false });
    expect(fake.calls).toContainEqual({
      table: "rpc:set_run_of_show_row_timed", method: "rpc", args: [{ p_row: "r1", p_timed: false }],
    });
  });

  it("throws the RPC error", async () => {
    const fake = createFakeSupabase({
      "rpc:set_run_of_show_row_timed": { data: null, error: new Error("run_of_show_timed_not_item") },
    });
    await expect(setRunOfShowRowTimed(asClient(fake), { rowId: "r1", timed: false })).rejects.toThrow(
      "run_of_show_timed_not_item",
    );
  });
});

describe("fetchRunOfShowSheetSummaries", () => {
  it("makes no call for an empty list", async () => {
    const fake = createFakeSupabase();
    expect(await fetchRunOfShowSheetSummaries(asClient(fake), [])).toEqual([]);
    expect(fake.calls).toEqual([]);
  });

  it("maps rows and dedupes ids", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_sheet_summaries": {
        data: [{ show_date_id: "d1", row_count: 14, total_seconds: 6120, untimed_count: 1 }],
      },
    });
    const out = await fetchRunOfShowSheetSummaries(asClient(fake), ["d1", "d2", "d1"]);
    expect(out).toEqual([{ showDateId: "d1", rowCount: 14, totalSeconds: 6120, untimedCount: 1 }]);
    expect(fake.calls).toContainEqual({
      table: "rpc:run_of_show_sheet_summaries", method: "rpc", args: [{ p_show_date_ids: ["d1", "d2"] }],
    });
  });

  it("splits long lists into batches", async () => {
    const fake = createFakeSupabase({ "rpc:run_of_show_sheet_summaries": { data: [] } });
    const ids = Array.from({ length: RUN_OF_SHOW_SUMMARY_BATCH + 1 }, (_, i) => `d${i}`);
    await fetchRunOfShowSheetSummaries(asClient(fake), ids);
    expect(fake.calls.filter((c) => c.table === "rpc:run_of_show_sheet_summaries")).toHaveLength(2);
  });

  it("throws the RPC error", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_sheet_summaries": { data: null, error: new Error("boom") },
    });
    await expect(fetchRunOfShowSheetSummaries(asClient(fake), ["d1"])).rejects.toThrow("boom");
  });
});

describe("run of show version history", () => {
  it("lists versions with camelCase fields and the sheet argument", async () => {
    const fake = createFakeSupabase({
      "rpc:list_run_of_show_versions": {
        data: [
          {
            id: "v1", kind: "session", label: null, reason: null, meta: null, summary: { rows_added: 2 },
            created_at: "2026-12-16T10:00:00Z", last_edit_at: "2026-12-16T10:05:00Z",
            created_by_name: "Ana", editor_names: ["Ana", null], has_after: true,
          },
        ],
      },
    });
    const out = await fetchRunOfShowVersions(asClient(fake), { sheetId: "s1" });
    expect(fake.calls).toContainEqual({ table: "rpc:list_run_of_show_versions", method: "rpc", args: [{ p_sheet: "s1" }] });
    expect(out).toEqual([
      {
        id: "v1", kind: "session", label: null, reason: null, meta: {}, summary: { rows_added: 2 },
        createdAt: "2026-12-16T10:00:00Z", lastEditAt: "2026-12-16T10:05:00Z",
        createdByName: "Ana", editorNames: ["Ana", null], hasAfter: true,
      },
    ]);
  });

  it("returns an empty list for a null answer and rethrows errors", async () => {
    expect(await fetchRunOfShowVersions(asClient(createFakeSupabase({})), { sheetId: "s1" })).toEqual([]);
    const boom = new Error("run_of_show_forbidden");
    const fake = createFakeSupabase({ "rpc:list_run_of_show_versions": { data: null, error: boom } });
    await expect(fetchRunOfShowVersions(asClient(fake), { sheetId: "s1" })).rejects.toBe(boom);
  });

  it("maps a version state, normalising columns and artist ids", async () => {
    const fake = createFakeSupabase({
      "rpc:get_run_of_show_version_state": {
        data: {
          snapshot: {
            columns: [{ key: "sound", label: "Sound", width: 120, visible: true }],
            builtin_columns: { title: { label: " Act ", width: 200 }, bogus: { label: "x" } },
            column_order: ["title", 7, "sound"],
            rows: [{ id: "r1", position: 0, kind: "item", title: "Open", duration_seconds: 60, timed: true, cells: {}, artist_ids: ["a1"] }],
          },
          artist_names: [{ id: "a1", name: "Lena" }],
        },
      },
    });
    const out = await fetchRunOfShowVersionState(asClient(fake), { versionId: "v1" });
    expect(fake.calls).toContainEqual({ table: "rpc:get_run_of_show_version_state", method: "rpc", args: [{ p_version: "v1" }] });
    expect(out?.snapshot.builtin_columns).toEqual({ title: { label: "Act", width: 200 } });
    expect(out?.snapshot.column_order).toEqual(["title", "sound"]);
    expect(out?.snapshot.rows[0]).toMatchObject({ id: "r1", title: "Open", artistIds: ["a1"] });
    expect(out?.snapshot.rows[0]).not.toHaveProperty("artist_ids");
    expect(out?.artistNames).toEqual([{ id: "a1", name: "Lena" }]);
  });

  it("returns null when there is nothing to preview", async () => {
    expect(await fetchRunOfShowVersionState(asClient(createFakeSupabase({})), { versionId: "v1" })).toBeNull();
  });

  it("saves a named version and returns its id", async () => {
    const fake = createFakeSupabase({ "rpc:save_run_of_show_version": { data: "v9" } });
    expect(await saveRunOfShowVersion(asClient(fake), { sheetId: "s1", label: "Final" })).toBe("v9");
    expect(fake.calls).toContainEqual({ table: "rpc:save_run_of_show_version", method: "rpc", args: [{ p_sheet: "s1", p_label: "Final" }] });
  });

  it("restores a version and rethrows the database error", async () => {
    const fake = createFakeSupabase({});
    await restoreRunOfShowVersion(asClient(fake), { versionId: "v1" });
    expect(fake.calls).toContainEqual({ table: "rpc:restore_run_of_show_version", method: "rpc", args: [{ p_version: "v1" }] });
    const boom = new Error("run_of_show_live");
    const bad = createFakeSupabase({ "rpc:restore_run_of_show_version": { data: null, error: boom } });
    await expect(restoreRunOfShowVersion(asClient(bad), { versionId: "v1" })).rejects.toBe(boom);
  });
});

describe("templates", () => {
  it("lists the org's templates through list_run_of_show_templates", async () => {
    const fake = createFakeSupabase({
      "rpc:list_run_of_show_templates": {
        data: [
          {
            id: "t1", name: "Gala", description: null, row_count: 12, total_seconds: 5400,
            column_labels: ["Sound", null], default_show_id: "sh1", used_on: 3, updated_at: "2026-12-16T10:00:00Z",
          },
        ],
      },
    });
    const out = await fetchRunOfShowTemplates(asClient(fake), { orgId: "o1" });
    expect(fake.calls).toContainEqual({ table: "rpc:list_run_of_show_templates", method: "rpc", args: [{ p_org: "o1" }] });
    expect(out).toEqual([
      {
        id: "t1", name: "Gala", description: null, rowCount: 12, totalSeconds: 5400,
        columnLabels: ["Sound", ""], defaultShowId: "sh1", usedOn: 3, updatedAt: "2026-12-16T10:00:00Z",
      },
    ]);
  });

  it("returns an empty list for a null answer and rethrows errors", async () => {
    expect(await fetchRunOfShowTemplates(asClient(createFakeSupabase({})), { orgId: "o1" })).toEqual([]);
    const boom = new Error("run_of_show_forbidden");
    const fake = createFakeSupabase({ "rpc:list_run_of_show_templates": { data: null, error: boom } });
    await expect(fetchRunOfShowTemplates(asClient(fake), { orgId: "o1" })).rejects.toBe(boom);
  });

  it("saves a template and returns its id", async () => {
    const fake = createFakeSupabase({ "rpc:save_run_of_show_template": { data: "t9" } });
    const id = await saveRunOfShowTemplate(asClient(fake), {
      sheetId: "s1", name: "Gala", description: "Two acts", defaultForShow: true,
    });
    expect(id).toBe("t9");
    expect(fake.calls).toContainEqual({
      table: "rpc:save_run_of_show_template", method: "rpc",
      args: [{ p_sheet: "s1", p_name: "Gala", p_description: "Two acts", p_default_for_show: true }],
    });
  });

  it("rethrows a save error untouched", async () => {
    const boom = { message: "run_of_show_template_name_taken", code: "23505" };
    const fake = createFakeSupabase({ "rpc:save_run_of_show_template": { data: null, error: boom } });
    await expect(
      saveRunOfShowTemplate(asClient(fake), { sheetId: "s1", name: "Gala", description: null, defaultForShow: false }),
    ).rejects.toBe(boom);
  });

  it.each([
    [
      "update",
      () => updateRunOfShowTemplate,
      { templateId: "t1", name: "Gala", description: null },
      "update_run_of_show_template",
      { p_template: "t1", p_name: "Gala", p_description: null },
    ],
    [
      "set default",
      () => setRunOfShowTemplateDefault,
      { templateId: "t1", showId: null },
      "set_run_of_show_template_default",
      { p_template: "t1", p_show: null },
    ],
    ["delete", () => deleteRunOfShowTemplate, { templateId: "t1" }, "delete_run_of_show_template", { p_template: "t1" }],
  ] as const)("%s calls its RPC and rethrows its error", async (_label, getFn, args, rpc, rpcArgs) => {
    const fn = getFn() as (c: never, a: typeof args) => Promise<void>;
    const fake = createFakeSupabase({});
    await fn(asClient(fake), args);
    expect(fake.calls).toContainEqual({ table: `rpc:${rpc}`, method: "rpc", args: [rpcArgs] });
    const boom = new Error("run_of_show_template_not_found");
    const bad = createFakeSupabase({ [`rpc:${rpc}`]: { data: null, error: boom } });
    await expect(fn(asClient(bad), args)).rejects.toBe(boom);
  });

  it("maps the dates a template is used on", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_template_dates": {
        data: [
          { show_date_id: "d1", date: "2026-12-20", show_title: "Gala", venue: "Hall" },
          { show_date_id: "d2", date: "2026-12-21", show_title: null, venue: null },
        ],
      },
    });
    const out = await fetchRunOfShowTemplateDates(asClient(fake), { templateId: "t1" });
    expect(fake.calls).toContainEqual({ table: "rpc:run_of_show_template_dates", method: "rpc", args: [{ p_template: "t1" }] });
    expect(out).toEqual([
      { showDateId: "d1", date: "2026-12-20", showTitle: "Gala", venue: "Hall" },
      { showDateId: "d2", date: "2026-12-21", showTitle: "", venue: null },
    ]);
    expect(await fetchRunOfShowTemplateDates(asClient(createFakeSupabase({})), { templateId: "t1" })).toEqual([]);
  });

  it("applies a template and returns the target sheet id", async () => {
    const fake = createFakeSupabase({ "rpc:copy_run_of_show_from_template": { data: "sheet-1" } });
    const id = await copyRunOfShowFromTemplate(asClient(fake), { showDateId: "d1", templateId: "t1", replace: true });
    expect(id).toBe("sheet-1");
    expect(fake.calls).toContainEqual({
      table: "rpc:copy_run_of_show_from_template", method: "rpc",
      args: [{ p_show_date: "d1", p_template: "t1", p_replace: true }],
    });
    const boom = new Error("run_of_show_copy_target_not_empty");
    const bad = createFakeSupabase({ "rpc:copy_run_of_show_from_template": { data: null, error: boom } });
    await expect(
      copyRunOfShowFromTemplate(asClient(bad), { showDateId: "d1", templateId: "t1", replace: false }),
    ).rejects.toBe(boom);
  });
});

describe("segments", () => {
  it("reads the org's segments, sorted by name ignoring case, with their row titles", async () => {
    const fake = createFakeSupabase({
      run_of_show_segments: {
        data: [
          {
            id: "g2", name: "encore", row_count: 2, total_seconds: 300, updated_at: "u2",
            rows: [{ position: 0, kind: "item", title: "Bow" }, { position: 1, kind: "note" }],
          },
          { id: "g1", name: "Act one", row_count: 1, total_seconds: 60, updated_at: "u1", rows: [{ title: "Open" }] },
          { id: "g3", name: "Broken", row_count: 0, total_seconds: 0, updated_at: "u3", rows: null },
        ],
      },
    });
    const out = await fetchRunOfShowSegments(asClient(fake), { orgId: "o1" });
    expect(fake.calls).toContainEqual({
      table: "run_of_show_segments", method: "select", args: ["id, name, row_count, total_seconds, rows, updated_at"],
    });
    expect(fake.calls).toContainEqual({ table: "run_of_show_segments", method: "eq", args: ["org_id", "o1"] });
    expect(out).toEqual([
      { id: "g1", name: "Act one", rowCount: 1, totalSeconds: 60, rowTitles: ["Open"], updatedAt: "u1" },
      { id: "g3", name: "Broken", rowCount: 0, totalSeconds: 0, rowTitles: [], updatedAt: "u3" },
      { id: "g2", name: "encore", rowCount: 2, totalSeconds: 300, rowTitles: ["Bow", ""], updatedAt: "u2" },
    ]);
  });

  it("rethrows a read error", async () => {
    const boom = new Error("boom");
    const fake = createFakeSupabase({ run_of_show_segments: { data: null, error: boom } });
    await expect(fetchRunOfShowSegments(asClient(fake), { orgId: "o1" })).rejects.toBe(boom);
  });

  it("saves a segment from rows and returns its id", async () => {
    const fake = createFakeSupabase({ "rpc:save_run_of_show_segment": { data: "g9" } });
    expect(await saveRunOfShowSegment(asClient(fake), { sheetId: "s1", rowIds: ["r1", "r2"], name: "Encore" })).toBe("g9");
    expect(fake.calls).toContainEqual({
      table: "rpc:save_run_of_show_segment", method: "rpc",
      args: [{ p_sheet: "s1", p_row_ids: ["r1", "r2"], p_name: "Encore" }],
    });
    const boom = new Error("run_of_show_segment_too_long");
    const bad = createFakeSupabase({ "rpc:save_run_of_show_segment": { data: null, error: boom } });
    await expect(saveRunOfShowSegment(asClient(bad), { sheetId: "s1", rowIds: [], name: "x" })).rejects.toBe(boom);
  });

  it("renames and deletes a segment, rethrowing errors", async () => {
    const fake = createFakeSupabase({});
    await renameRunOfShowSegment(asClient(fake), { segmentId: "g1", name: "Finale" });
    await deleteRunOfShowSegment(asClient(fake), { segmentId: "g1" });
    expect(fake.calls).toContainEqual({
      table: "rpc:rename_run_of_show_segment", method: "rpc", args: [{ p_segment: "g1", p_name: "Finale" }],
    });
    expect(fake.calls).toContainEqual({ table: "rpc:delete_run_of_show_segment", method: "rpc", args: [{ p_segment: "g1" }] });
    const boom = new Error("run_of_show_segment_not_found");
    const bad = createFakeSupabase({
      "rpc:rename_run_of_show_segment": { data: null, error: boom },
      "rpc:delete_run_of_show_segment": { data: null, error: boom },
    });
    await expect(renameRunOfShowSegment(asClient(bad), { segmentId: "g1", name: "x" })).rejects.toBe(boom);
    await expect(deleteRunOfShowSegment(asClient(bad), { segmentId: "g1" })).rejects.toBe(boom);
  });

  it("inserts a segment and returns the rows added", async () => {
    const fake = createFakeSupabase({ "rpc:insert_run_of_show_segment": { data: 4 } });
    expect(
      await insertRunOfShowSegment(asClient(fake), { sheetId: "s1", afterRowId: null, segmentId: "g1" }),
    ).toBe(4);
    expect(fake.calls).toContainEqual({
      table: "rpc:insert_run_of_show_segment", method: "rpc",
      args: [{ p_sheet: "s1", p_after_row: null, p_segment: "g1" }],
    });
    const boom = new Error("run_of_show_row_limit");
    const bad = createFakeSupabase({ "rpc:insert_run_of_show_segment": { data: null, error: boom } });
    await expect(
      insertRunOfShowSegment(asClient(bad), { sheetId: "s1", afterRowId: "r1", segmentId: "g1" }),
    ).rejects.toBe(boom);
  });
});
