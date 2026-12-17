import { assertEquals } from "./test-asserts.ts";
import { planSheetImport, type SheetCatalog, type SheetDateRaw } from "./seasonPlan.ts";

const empty = (): SheetCatalog => ({ showByKey: new Map(), cityByKey: new Map(), existingDateKeys: new Set() });
const opts = { createMissing: true, skipPast: true, today: "2026-12-06" };
let n = 0;
const row = (o: Partial<SheetDateRaw>): SheetDateRaw => ({
  program: "Nachtzirkus", subProgram: "", date: "2027-01-10", city: "Berlin",
  session_1: null, session_2: null, session_3: null, venue: null, rowIndex: ++n, ...o,
});

Deno.test("plans new shows, cities, venues and dates for an empty catalog", () => {
  const p = planSheetImport([
    row({ venue: "Tempodrom" }),
    row({ date: "2027-01-11", city: "Hamburg" }),
    row({ program: "Gala", date: "2027-01-12", venue: "Tempodrom" }),
  ], empty(), opts);
  assertEquals(p.shows.length, 2);
  assertEquals(p.shows.every((s) => s.showId === null), true);
  assertEquals(p.shows[0].dateCount, 2);
  assertEquals(p.cities.length, 2);
  assertEquals(p.venues, ["Tempodrom"]);
  assertEquals(p.newDates, 3);
  assertEquals(p.skips, []);
});

Deno.test("case and spaces do not split one show", () => {
  const p = planSheetImport([row({}), row({ program: " nachtzirkus ", date: "2027-01-11" })], empty(), opts);
  assertEquals(p.shows.length, 1);
  assertEquals(p.shows[0].program, "Nachtzirkus");
});

Deno.test("skips with codes", () => {
  const rows = [
    row({ rowIndex: 1 }),
    row({ rowIndex: 2, date: "" }),
    row({ rowIndex: 3, date: "2027-02-31" }),
    row({ rowIndex: 4, date: "2026-11-12" }),
    row({ rowIndex: 5, date: "2027-03-01" }),
    row({ rowIndex: 6, date: "2027-03-01" }),
  ];
  assertEquals(planSheetImport(rows, empty(), opts).skips, [
    { rowIndex: 2, code: "missing_date" },
    { rowIndex: 3, code: "invalid_date", value: "2027-02-31" },
    { rowIndex: 4, code: "past_date", value: "2026-11-12" },
    { rowIndex: 6, code: "duplicate_row", duplicateOf: 5 },
  ]);
});

Deno.test("without createMissing it holds unknown shows and cities like today", () => {
  const cat = empty();
  cat.showByKey.set("nachtzirkus", "s1");
  const p = planSheetImport(
    [row({ rowIndex: 1 }), row({ rowIndex: 2, program: "Gala" })],
    cat, { ...opts, createMissing: false },
  );
  assertEquals(p.skips.map((s) => s.code), ["unknown_city", "unknown_show"]);
  assertEquals(p.rows.length, 0);
});

Deno.test("an existing sheet date with an unknown city still updates", () => {
  const cat = empty();
  cat.showByKey.set("nachtzirkus", "s1");
  cat.existingDateKeys.add("s1|2027-01-10");
  const p = planSheetImport([row({})], cat, { ...opts, createMissing: false });
  assertEquals(p.skips, []);
  assertEquals(p.rows[0].existing, true);
  assertEquals(p.rows[0].cityKey, "berlin");
  assertEquals(p.updatedDates, 1);
});

Deno.test("skipPast false keeps past dates", () => {
  const p = planSheetImport([row({ date: "2026-11-12" })], empty(), { ...opts, skipPast: false });
  assertEquals(p.skips, []);
  assertEquals(p.rows.length, 1);
});

Deno.test("skipPast uses the row's city today when the city has its own zone, else the workspace today", () => {
  // The workspace is already on Dec 7; a London city is still on Dec 6.
  const todayByCityKey = new Map([["london", "2026-12-06"]]);
  const p = planSheetImport(
    [row({ date: "2026-12-06", city: "London" }), row({ date: "2026-12-06", city: "Berlin" }), row({ date: "2026-12-06", city: "" })],
    empty(),
    { ...opts, today: "2026-12-07", todayByCityKey },
  );
  assertEquals(p.rows.map((r) => r.cityKey), ["london"]);
  assertEquals(p.skips.map((s) => s.code), ["past_date", "past_date"]);
});
