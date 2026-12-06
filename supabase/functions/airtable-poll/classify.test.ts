import { assertEquals } from "../_shared/test-asserts.ts";
import { classifyAirtableRecord, planFromClassified, type ClassifiedRecord } from "./classify.ts";

const MAP = { date: "Date", program: "Program", sub_program: "Sub", city: "City", venue: "Venue", session_1: "S1", status_field: "Status", cancelled_value: "Cancelled", cancellation_reason_field: "Reason" };

Deno.test("classifyAirtableRecord: a record without a date is a missing_date skip", () => {
  assertEquals(classifyAirtableRecord({ Sub: "Abend" }, MAP, {}), { kind: "skip", code: "missing_date" });
});

Deno.test("classifyAirtableRecord: program + sub-program build the composite key, sub-program alone is the legacy key", () => {
  const r = classifyAirtableRecord({ Date: "2026-12-10", Program: " Nachtzirkus ", Sub: "Abend", S1: "2026-12-10T19:30:00.000Z" }, MAP, {});
  if (r.kind !== "row") throw new Error("expected a row");
  assertEquals(r.programKey, "Nachtzirkus|Abend");
  assertEquals(r.legacyKey, "Abend");
  assertEquals(r.program, "Nachtzirkus");
  assertEquals(r.subProgram, "Abend");
  assertEquals(r.session_1, "19:30");
  assertEquals(r.date, "2026-12-10");
});

Deno.test("classifyAirtableRecord: a linked city record id resolves through linkMaps.city", () => {
  const r = classifyAirtableRecord({ Date: "2026-12-10", Sub: "Abend", City: ["recCity1"], Venue: ["recV1", "recV2"] }, MAP, {
    city: new Map([["recCity1", "Berlin"]]),
    venue: new Map([["recV1", "Tempodrom"], ["recV2", "Halle 2"]]),
  });
  if (r.kind !== "row") throw new Error("expected a row");
  assertEquals(r.cityName, "Berlin");
  assertEquals(r.cityKey, "berlin");
  assertEquals(r.venue, "Tempodrom, Halle 2");
});

Deno.test("classifyAirtableRecord: the cancelled status option marks the row cancelled with its reason", () => {
  const r = classifyAirtableRecord({ Date: "2026-12-10", Sub: "Abend", Status: "Cancelled", Reason: "Venue flooded" }, MAP, {});
  if (r.kind !== "row") throw new Error("expected a row");
  assertEquals(r.cancelled, true);
  assertEquals(r.cancellationReason, "Venue flooded");
  const live = classifyAirtableRecord({ Date: "2026-12-10", Sub: "Abend", Status: "Confirmed" }, MAP, {});
  if (live.kind !== "row") throw new Error("expected a row");
  assertEquals(live.cancelled, false);
});

function row(over: Partial<Extract<ClassifiedRecord, { kind: "row" }>>): ClassifiedRecord {
  return {
    kind: "row", date: "2026-12-10", programKey: "Nachtzirkus|Abend", program: "Nachtzirkus", subProgram: "Abend",
    legacyKey: "Abend", cityKey: null, cityName: null, venue: null,
    session_1: null, session_2: null, session_3: null, cancelled: false, cancellationReason: null,
    ...over,
  };
}

Deno.test("planFromClassified: aggregates shows, cities, venues, rows and skips", () => {
  const plan = planFromClassified(
    [
      { id: "rec1", result: row({ cityKey: "berlin", cityName: "Berlin", venue: "Tempodrom" }) },
      { id: "rec2", result: { kind: "skip", code: "missing_date" } },
      { id: "rec3", result: row({ date: "2026-12-01T00:00:00.000Z" }) },
      { id: "rec4", result: row({ date: "2026-12-20T00:00:00.000Z", cityKey: "hamburg", cityName: "Hamburg", venue: "Tempodrom" }) },
      { id: "rec5", result: row({ programKey: "Solo", program: null, subProgram: "Solo", legacyKey: "Solo" }) },
      { id: "rec6", result: row({ programKey: "Other|Late", program: "Other", subProgram: "Late", legacyKey: "Late" }) },
    ],
    {
      showByKey: new Map([["Abend", "show-legacy"], ["Solo", "show-solo"]]),
      cityByKey: new Map([["berlin", "city-berlin"]]),
      existingRecordIds: new Set(["rec1"]),
    },
  );

  assertEquals(plan.rowsRead, 6);
  assertEquals(plan.skips, [
    { rowIndex: 2, code: "missing_date" },
  ]);
  assertEquals(plan.shows, [
    { key: "Nachtzirkus|Abend", program: "Nachtzirkus", subProgram: "Abend", showId: "show-legacy", dateCount: 3 },
    { key: "Solo", program: "", subProgram: "Solo", showId: "show-solo", dateCount: 1 },
    { key: "Other|Late", program: "Other", subProgram: "Late", showId: null, dateCount: 1 },
  ]);
  assertEquals(plan.cities, [
    { key: "berlin", name: "Berlin", cityId: "city-berlin" },
    { key: "hamburg", name: "Hamburg", cityId: null },
  ]);
  assertEquals(plan.venues, ["Tempodrom"]);
  assertEquals(plan.rows.map((r) => [r.rowIndex, r.date, r.existing]), [
    [1, "2026-12-10", true],
    [3, "2026-12-01", false],
    [4, "2026-12-20", false],
    [5, "2026-12-10", false],
    [6, "2026-12-10", false],
  ]);
  assertEquals(plan.newDates, 4);
  assertEquals(plan.updatedDates, 1);
});

Deno.test("planFromClassified: a composite key match wins over the legacy key", () => {
  const plan = planFromClassified(
    [{ id: "rec1", result: row({}) }],
    { showByKey: new Map([["Abend", "show-legacy"], ["Nachtzirkus|Abend", "show-composite"]]), cityByKey: new Map(), existingRecordIds: new Set() },
  );
  assertEquals(plan.shows[0].showId, "show-composite");
});

Deno.test("planFromClassified: a row with no program or sub-program is a missing_show skip", () => {
  const plan = planFromClassified(
    [{ id: "rec1", result: row({ programKey: null, program: null, subProgram: null, legacyKey: null }) }],
    { showByKey: new Map(), cityByKey: new Map(), existingRecordIds: new Set() },
  );
  assertEquals(plan.skips, [{ rowIndex: 1, code: "missing_show" }]);
  assertEquals(plan.rows.length, 0);
});


Deno.test("planFromClassified: a past record is a kept row, because the sync imports it too", () => {
  const plan = planFromClassified(
    [{ id: "rec1", result: row({ date: "2020-01-15T00:00:00.000Z" }) }],
    { showByKey: new Map(), cityByKey: new Map(), existingRecordIds: new Set() },
  );
  assertEquals(plan.skips, []);
  assertEquals(plan.rows.map((r) => r.date), ["2020-01-15"]);
  assertEquals(plan.newDates, 1);
});

Deno.test("planFromClassified: a program with a blank sub-program is a missing_show skip unless a show is keyed by the program alone", () => {
  const blank = row({ programKey: "Nachtzirkus", program: "Nachtzirkus", subProgram: "  ", legacyKey: null });
  const unlinked = planFromClassified(
    [{ id: "rec1", result: blank }],
    { showByKey: new Map(), cityByKey: new Map(), existingRecordIds: new Set() },
  );
  assertEquals(unlinked.skips, [{ rowIndex: 1, code: "missing_show" }]);
  assertEquals(unlinked.shows, []);
  assertEquals(unlinked.rows.length, 0);

  // The sync resolves showByKey.get("Nachtzirkus"), so an existing program-keyed show imports it.
  const linked = planFromClassified(
    [{ id: "rec1", result: blank }],
    { showByKey: new Map([["Nachtzirkus", "show-prog"]]), cityByKey: new Map(), existingRecordIds: new Set() },
  );
  assertEquals(linked.skips, []);
  assertEquals(linked.shows.map((s) => s.showId), ["show-prog"]);
  assertEquals(linked.rows.length, 1);
});
