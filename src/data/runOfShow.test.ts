import { describe, it, expect, expectTypeOf } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import type { RunOfShowSheet, RunOfShowRow, RunOfShowRowArtist, RunOfShowColumn } from "@/types";
import { createFakeSupabase } from "@/test/supabaseFake";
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
