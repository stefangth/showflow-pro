import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import {
  fetchRunOfShow,
  createRunOfShowSheet,
  insertRunOfShowRow,
  updateRunOfShowRow,
  setRunOfShowRowKind,
  setRunOfShowCell,
  deleteRunOfShowRow,
  reorderRunOfShowRows,
  updateRunOfShowColumn,
  setRunOfShowColumns,
  setRowArtists,
  fetchBookedArtistsForDate,
  fetchRunOfShowRowCount,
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

describe("createRunOfShowSheet", () => {
  it("inserts for the date and returns the sheet", async () => {
    const fake = createFakeSupabase({ run_of_show_sheets: { data: { id: "s1" } } });
    const s = await createRunOfShowSheet(asClient(fake), { showDateId: "d1" });
    expect(s.id).toBe("s1");
    expect(fake.calls).toContainEqual({ table: "run_of_show_sheets", method: "insert", args: [{ show_date_id: "d1" }] });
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

  it("column RPCs pass the patch and columns", async () => {
    const fake = createFakeSupabase();
    await updateRunOfShowColumn(asClient(fake), { sheetId: "s1", key: "k", patch: { width: 120 } });
    const cols = [{ key: "k", label: "K", width: 100, visible: true }];
    await setRunOfShowColumns(asClient(fake), { sheetId: "s1", columns: cols });
    expect(fake.calls.map((c) => [c.table, c.args[0]])).toEqual([
      ["rpc:update_run_of_show_column", { p_sheet: "s1", p_key: "k", p_patch: { width: 120 } }],
      ["rpc:set_run_of_show_columns", { p_sheet: "s1", p_columns: cols }],
    ]);
  });

  it("throws RPC errors instead of swallowing them", async () => {
    const fake = createFakeSupabase({ "rpc:set_run_of_show_cell": { data: null, error: new Error("denied") } });
    await expect(setRunOfShowCell(asClient(fake), { rowId: "r", key: "k", value: "v" })).rejects.toThrow("denied");
  });
});

describe("updateRunOfShowRow / deleteRunOfShowRow", () => {
  it("sends only title and duration_seconds, never kind, cells or position", async () => {
    const fake = createFakeSupabase();
    await updateRunOfShowRow(asClient(fake), {
      rowId: "r1",
      patch: { title: "Opening", duration_seconds: 30, cells: {}, position: 4, kind: "note" } as never,
    });
    const upd = fake.calls.find((c) => c.method === "update");
    expect(upd?.args[0]).toEqual({ title: "Opening", duration_seconds: 30 });
    expect(fake.calls).toContainEqual({ table: "run_of_show_rows", method: "eq", args: ["id", "r1"] });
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
