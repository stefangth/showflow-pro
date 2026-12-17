/**
 * DI tests for import-sheet-dates — the Google Sheet -> show_dates importer edge
 * function. Reduced-scope mirror of airtable-poll's syncOrg: one org, client-parsed
 * rows, resolved against the org catalog by plain (program, sub_program) / city name.
 *
 * Contract:
 *  - OPTIONS -> preflight
 *  - no Bearer -> 401
 *  - wrong role (artist) -> 403 (requireOrgRole producer+admin)
 *  - org lacks booking_flow entitlement -> 403 (requireFeature)
 *  - happy path: resolves show + city, imports, holds an unresolved-city row, opens
 *    tier-1 for the new date (RPC's new_ids used directly)
 *  - no new dates -> no tier opened
 */

import { assertEquals, assertExists } from "../_shared/test-asserts.ts";
import { bindFakeFrom, makeFakeDeps, makeRequest, setFakeFrom } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const ORG = "org-1";

function sheetReq(body: Record<string, unknown>, headers: Record<string, string> = { Authorization: "Bearer jwt" }) {
  return makeRequest({ headers, body });
}

/** The original response counters, without the create-missing additions. */
function counts(b: Record<string, unknown>) {
  const { created_shows: _s, created_cities: _c, skips: _k, ...rest } = b;
  return rest;
}

const CATALOG = {
  shows: { data: [{ id: "showC1", program: "Cats", sub_program: "Evening" }], error: null },
  cities: { data: [{ id: "cityB1", name: "Berlin" }], error: null },
  airtable_sync_log: { data: { id: "log-1" }, error: null },
};

Deno.test("import-sheet-dates DI: OPTIONS -> preflight (204)", async () => {
  const { deps } = makeFakeDeps();
  const res = await handle(makeRequest({ method: "OPTIONS" }), deps);
  assertEquals(res.status, 204);
});

Deno.test("import-sheet-dates DI: no Authorization -> 401", async () => {
  const { deps } = makeFakeDeps();
  const res = await handle(sheetReq({ org_id: ORG, rows: [] }, {}), deps);
  assertEquals(res.status, 401);
});

Deno.test("import-sheet-dates DI: rows not an array -> 400", async () => {
  const { deps } = makeFakeDeps();
  const res = await handle(sheetReq({ org_id: ORG, rows: {} }), deps);
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "rows must be an array");
});

Deno.test("import-sheet-dates DI: more than 5000 rows -> 400 before auth or reads", async () => {
  const { deps, calls } = makeFakeDeps();
  const rows = Array.from({ length: 5001 }, (_, i) => ({ rowIndex: i + 2, date: "2027-01-01" }));
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 400);
  assertEquals((await res.json()).error, "too_many_rows");
  assertEquals(calls.length, 0);
});

for (const [label, rows] of [
  ["a null row", [null]],
  ["a non-object row", ["2027-01-01"]],
  ["a non-integer rowIndex", [{ rowIndex: "2", date: "2027-01-01" }]],
  ["a duplicate rowIndex", [{ rowIndex: 2, date: "2027-01-01" }, { rowIndex: 2, date: "2027-01-02" }]],
  ["a numeric program", [{ rowIndex: 2, date: "2027-01-01", program: 42 }]],
  ["an object city", [{ rowIndex: 2, date: "2027-01-01", city: { name: "Berlin" } }]],
  ["a 201-character program", [{ rowIndex: 2, date: "2027-01-01", program: "x".repeat(201) }]],
] as const) {
  Deno.test(`import-sheet-dates DI: ${label} -> 400 invalid_rows before auth or reads`, async () => {
    const { deps, calls } = makeFakeDeps();
    const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
    assertEquals(res.status, 400);
    assertEquals((await res.json()).error, "invalid_rows");
    assertEquals(calls.length, 0);
  });
}

Deno.test("import-sheet-dates DI: wrong role (artist) -> 403", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "artist" }, error: null } },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows: [] }), deps);
  assertEquals(res.status, 403);
});

Deno.test("import-sheet-dates DI: feature off -> 403", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null } },
    rpcs: { is_feature_enabled: { data: false, error: null } },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows: [] }), deps);
  assertEquals(res.status, 403);
  const body = await res.json();
  assertEquals(body.error, "feature_disabled");
});

Deno.test("import-sheet-dates DI: resolves show + city, imports, holds unresolved city, opens tier-1", async () => {
  const rows = [
    {
      program: "Cats", subProgram: "Evening", date: "2026-09-01", city: "Berlin",
      session_1: "19:30", session_2: null, session_3: null, venue: "Big Top", rowIndex: 1,
    },
    {
      program: "Cats", subProgram: "Evening", date: "2026-09-02", city: "Paris",
      session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 2,
    },
  ];

  const { deps, calls, invokeCalls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      ...CATALOG,
      bookings: { data: [{ id: "b-1" }], error: null }, // the org has asked before
      show_dates: { data: [{ id: "sd-1", show_id: "showC1", date: "2026-09-01" }], error: null },
    },
    rpcs: {
      import_sheet_dates: { data: { new_count: 1, updated_count: 0, new_ids: ["sd-1"] }, error: null },
    },
  });

  const syncLogInserts: unknown[] = [];
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { syncLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });

  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const resBody = await res.json();
  assertEquals(counts(resBody), { processed: 2, new_dates: 1, updated: 0, held: 1, tiers_opened: 1 });

  // The RPC got exactly the ONE resolved row (Paris held out).
  const rpcCalls = calls.filter((c) => c.table === "rpc:import_sheet_dates").map((c) => c.args[0]);
  assertEquals(rpcCalls.length, 1);
  const rpcArgs = rpcCalls[0] as { p_org: string; p_rows: Array<{ show_id: string; date: string; city_id: string | null }> };
  assertEquals(rpcArgs.p_org, ORG);
  assertEquals(rpcArgs.p_rows.length, 1);
  assertEquals(rpcArgs.p_rows[0].show_id, "showC1");
  assertEquals(rpcArgs.p_rows[0].date, "2026-09-01");
  assertEquals(rpcArgs.p_rows[0].city_id, "cityB1");

  // sync_log: sheet_import
  assertEquals(syncLogInserts.length, 1);
  const logRow = syncLogInserts[0] as Record<string, unknown>;
  assertEquals(logRow.sync_type, "sheet_import");
  assertEquals(logRow.org_id, ORG);
  assertEquals(logRow.held_count, 1);
  assertEquals(logRow.new_count, 1);
  // imported_count reflects rows actually written (new + updated), not resolved rows sent to the RPC.
  assertEquals(logRow.imported_count, 1);

  // record_log: one imported_new + one held_unresolved
  assertEquals(recordLogInserts.length, 1);
  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  assertEquals(recordRows.length, 2);
  const heldRow = recordRows.find((r) => r.action === "held_unresolved");
  assertExists(heldRow);
  assertEquals(heldRow!.reason, "city 'Paris' not linked");
  const importedRow = recordRows.find((r) => r.action === "imported_new");
  assertExists(importedRow);
  assertEquals(importedRow!.show_date_id, "sd-1");

  // open-offer-tier invoked once with { show_date_id: "sd-1", tier: 1 }.
  assertEquals(invokeCalls.length, 1);
  assertEquals(invokeCalls[0].name, "open-offer-tier");
  assertEquals(invokeCalls[0].body, { show_date_id: "sd-1", tier: 1 });
});

Deno.test("import-sheet-dates DI: missing date -> held with 'missing date'", async () => {
  const rows = [
    { program: "Cats", subProgram: "Evening", date: "", city: "Berlin", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  ];
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, ...CATALOG },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(counts(body), { processed: 1, new_dates: 0, updated: 0, held: 1, tiers_opened: 0 });
  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  assertEquals(recordRows[0].reason, "missing date");
});

Deno.test("import-sheet-dates DI: unresolved program -> held", async () => {
  const rows = [
    { program: "Dogs", subProgram: "Matinee", date: "2026-09-01", city: "", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  ];
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, ...CATALOG },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  const body = await res.json();
  assertEquals(counts(body), { processed: 1, new_dates: 0, updated: 0, held: 1, tiers_opened: 0 });
  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  // Reason names the production (program / sub-program), never the bare sub-program alone.
  assertEquals(recordRows[0].reason, "program 'Dogs / Matinee' not linked");
});

Deno.test("import-sheet-dates DI: invalid date -> held, not sent to RPC, no 500", async () => {
  const rows = [
    { program: "Cats", subProgram: "Evening", date: "13.01.2026", city: "Berlin", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  ];
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, ...CATALOG },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(counts(body), { processed: 1, new_dates: 0, updated: 0, held: 1, tiers_opened: 0 });
  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  assertEquals(recordRows[0].reason, "invalid date '13.01.2026'");
  // Never sent to the RPC.
  const rpcCalls = calls.filter((c) => c.table === "rpc:import_sheet_dates");
  assertEquals(rpcCalls.length, 0);
});

Deno.test("import-sheet-dates DI: calendar-invalid date (2026-02-30) -> held, not sent to RPC, no 500", async () => {
  // Matches the ISO regex and parses via Date.parse (which silently rolls over to
  // 2026-03-02), but is not a real calendar date. Must be caught by the strict round-trip.
  const rows = [
    { program: "Cats", subProgram: "Evening", date: "2026-02-30", city: "Berlin", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  ];
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, ...CATALOG },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(counts(body), { processed: 1, new_dates: 0, updated: 0, held: 1, tiers_opened: 0 });
  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  assertEquals(recordRows[0].reason, "invalid date '2026-02-30'");
  // Never sent to the RPC.
  const rpcCalls = calls.filter((c) => c.table === "rpc:import_sheet_dates");
  assertEquals(rpcCalls.length, 0);
});

Deno.test("import-sheet-dates DI: unresolved city on an existing sheet date does not hold (updates); on a new date, holds", async () => {
  const rows = [
    // Existing sheet date (show_dates seed below has showC1/2026-09-01, source=sheet) re-imported with an unresolved city.
    { program: "Cats", subProgram: "Evening", date: "2026-09-01", city: "Paris", session_1: "20:00", session_2: null, session_3: null, venue: null, rowIndex: 1 },
    // A brand-new date with an unresolved city.
    { program: "Cats", subProgram: "Evening", date: "2026-09-05", city: "Paris", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 2 },
  ];
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      ...CATALOG,
      show_dates: { data: [{ id: "sd-1", show_id: "showC1", date: "2026-09-01" }], error: null },
    },
    rpcs: {
      import_sheet_dates: { data: { new_count: 0, updated_count: 1, new_ids: [] }, error: null },
    },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });

  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  // Existing 2026-09-01 row goes through (not held) and updates; the new 2026-09-05 row is held.
  assertEquals(counts(body), { processed: 2, new_dates: 0, updated: 1, held: 1, tiers_opened: 0 });

  const rpcCalls = calls.filter((c) => c.table === "rpc:import_sheet_dates").map((c) => c.args[0]);
  assertEquals(rpcCalls.length, 1);
  const rpcArgs = rpcCalls[0] as { p_rows: Array<{ show_id: string; date: string; city_id: string | null }> };
  assertEquals(rpcArgs.p_rows.length, 1);
  assertEquals(rpcArgs.p_rows[0].date, "2026-09-01");
  assertEquals(rpcArgs.p_rows[0].city_id, null);

  const recordRows = recordLogInserts[0] as Array<Record<string, unknown>>;
  const heldRow = recordRows.find((r) => r.action === "held_unresolved");
  assertExists(heldRow);
  assertEquals(heldRow!.reason, "city 'Paris' not linked");
  assertEquals((heldRow!.raw_fields as { date?: string }).date, "2026-09-05");
});

Deno.test("import-sheet-dates DI: no new dates -> no tier opened", async () => {
  const rows = [
    { program: "Cats", subProgram: "Evening", date: "2026-09-01", city: "", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  ];
  const { deps, invokeCalls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      ...CATALOG,
      show_dates: { data: [{ id: "sd-2", show_id: "showC1", date: "2026-09-01" }], error: null },
    },
    rpcs: {
      import_sheet_dates: { data: { new_count: 0, updated_count: 1, new_ids: [] }, error: null },
    },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(counts(body), { processed: 1, new_dates: 0, updated: 1, held: 0, tiers_opened: 0 });
  assertEquals(invokeCalls.length, 0);
});

Deno.test("import-sheet-dates DI: does not open offers for an org that has never asked", async () => {
  const rows = [{
    program: "Cats", subProgram: "Evening", date: "2026-09-01", city: "Berlin",
    session_1: "19:30", session_2: null, session_3: null, venue: null, rowIndex: 1,
  }];
  const { deps, invokeCalls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      ...CATALOG,
      show_dates: { data: [{ id: "sd-1", show_id: "showC1", date: "2026-09-01" }], error: null },
      bookings: { data: [], error: null },
      booking_audit_log: { data: [], error: null },
    },
    rpcs: { import_sheet_dates: { data: { new_count: 1, updated_count: 0, new_ids: ["sd-1"] }, error: null } },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.new_dates, 1);
  assertEquals(body.tiers_opened, 0);
  assertEquals(invokeCalls.filter((c) => c.name === "open-offer-tier").length, 0);
});

Deno.test("import-sheet-dates DI: does not open offers when the first-ask read fails (fails closed)", async () => {
  const rows = [{
    program: "Cats", subProgram: "Evening", date: "2026-09-01", city: "Berlin",
    session_1: "19:30", session_2: null, session_3: null, venue: null, rowIndex: 1,
  }];
  const { deps, invokeCalls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      ...CATALOG,
      show_dates: { data: [{ id: "sd-1", show_id: "showC1", date: "2026-09-01" }], error: null },
      bookings: { data: null, error: { message: "boom" } },
      booking_audit_log: { data: [], error: null },
    },
    rpcs: { import_sheet_dates: { data: { new_count: 1, updated_count: 0, new_ids: ["sd-1"] }, error: null } },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.new_dates, 1);
  assertEquals(body.tiers_opened, 0);
  assertEquals(invokeCalls.filter((c) => c.name === "open-offer-tier").length, 0);
});

// ── dry run / create-missing ────────────────────────────────────────────────

const NEW_ROWS = [
  { program: "Cats", subProgram: "Evening", date: "2099-09-01", city: "Berlin", session_1: "19:30", session_2: null, session_3: null, venue: " Big Top ", rowIndex: 1 },
  { program: "Dogs", subProgram: "", date: "2099-09-02", city: "Paris", session_1: null, session_2: null, session_3: null, venue: "  ", rowIndex: 2 },
  { program: "Mice", subProgram: "Matinee", date: "2099-09-03", city: "Paris", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 3 },
];

/** Wraps shows/cities so inserts become visible to later selects, like a real DB. */
function statefulCatalog(deps: ReturnType<typeof makeFakeDeps>["deps"]) {
  const store: Record<string, Array<Record<string, unknown>>> = { shows: [], cities: [] };
  const inserts: Record<string, unknown[]> = { shows: [], cities: [] };
  const originalFrom = bindFakeFrom(deps.admin);
  let n = 0;
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "shows" || table === "cities") {
      const origInsert = chain.insert.bind(chain);
      chain.insert = (p: unknown) => {
        const list = (Array.isArray(p) ? p : [p]) as Array<Record<string, unknown>>;
        inserts[table].push(...list);
        for (const r of list) store[table].push({ id: `${table}-new-${++n}`, ...r });
        return origInsert(p);
      };
      (chain as unknown as { then: unknown }).then = (f: (v: unknown) => unknown, r?: (e: unknown) => unknown) =>
        Promise.resolve({ data: [...store[table]], error: null }).then(f, r);
    }
    return chain;
  });
  return { store, inserts };
}

Deno.test("import-sheet-dates DI: dry run writes nothing and returns the plan", async () => {
  const { deps, calls, invokeCalls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, shows: { data: [], error: null }, cities: { data: [], error: null } },
  });
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, dry_run: true, create_missing: true }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.plan.shows.length, 3);
  assertEquals(body.plan.rowsRead, 3);
  const writes = calls.filter((c) => ["insert", "update", "upsert", "delete"].includes(c.method) || c.table === "rpc:import_sheet_dates");
  assertEquals(writes.length, 0);
  assertEquals(invokeCalls.length, 0);
});

Deno.test("import-sheet-dates DI: create_missing creates shows and cities then imports", async () => {
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, airtable_sync_log: { data: { id: "log-1" }, error: null } },
    rpcs: { import_sheet_dates: { data: { new_count: 3, updated_count: 0, new_ids: [] }, error: null } },
  });
  const { inserts } = statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.created_shows, 3);
  assertEquals(body.created_cities, 2);
  assertEquals(body.skips, []);
  assertEquals(inserts.shows[0], { org_id: ORG, program: "Cats", sub_program: "Evening", status: "active", main_cast_slots: null, understudy_slots: null });
  assertEquals((inserts.shows[1] as { sub_program: unknown }).sub_program, null);
  assertEquals(inserts.cities[0], { org_id: ORG, name: "Berlin" });
  const rpc = calls.filter((c) => c.table === "rpc:import_sheet_dates").map((c) => c.args[0]) as Array<{ p_rows: Array<Record<string, unknown>> }>;
  assertEquals(rpc.length, 1);
  assertEquals(rpc[0].p_rows.length, 3);
  assertEquals(rpc[0].p_rows[0].show_id, "shows-new-1");
  assertEquals(rpc[0].p_rows[0].city_id, "cities-new-4");
  assertEquals(rpc[0].p_rows[0].venue, "Big Top");
  assertEquals(rpc[0].p_rows[1].venue, null);
});

Deno.test("import-sheet-dates DI: create_missing twice does not duplicate", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, airtable_sync_log: { data: { id: "log-1" }, error: null } },
    rpcs: { import_sheet_dates: { data: { new_count: 3, updated_count: 0, new_ids: [] }, error: null } },
  });
  const { inserts } = statefulCatalog(deps);
  await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(inserts.shows.length, 3);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  const body = await res.json();
  assertEquals(inserts.shows.length, 3);
  assertEquals(inserts.cities.length, 2);
  assertEquals(body.created_shows, 0);
  assertEquals(body.created_cities, 0);
});

Deno.test("import-sheet-dates DI: no flags keeps today's holds", async () => {
  const rows = [{ program: "Dogs", subProgram: "", date: "2026-09-01", city: "", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 }];
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, ...CATALOG },
  });
  const recordLogInserts: unknown[] = [];
  const originalFrom = bindFakeFrom(deps.admin);
  setFakeFrom(deps.admin, (table: string) => {
    const chain = originalFrom(table);
    if (table === "airtable_sync_record_log") {
      const orig = chain.insert.bind(chain);
      chain.insert = (p: unknown) => { recordLogInserts.push(p); return (orig as (x: unknown) => ReturnType<typeof orig>)(p); };
    }
    return chain;
  });
  const res = await handle(sheetReq({ org_id: ORG, rows }), deps);
  assertEquals(res.status, 200);
  assertEquals((recordLogInserts[0] as Array<Record<string, unknown>>)[0].reason, "program 'Dogs' not linked");
  assertEquals(calls.filter((c) => c.table === "shows" && c.method === "insert").length, 0);
});

// ── create_missing capability gate (producers only; admins bypass) ──────────

/** Producer deps with per-capability answers from the is_capability_enabled RPC. */
function producerCapDeps(enabled: Record<string, boolean>) {
  const made = makeFakeDeps({
    authUser: { id: "p1" },
    tables: {
      org_memberships: { data: { role: "producer" }, error: null },
      platform_admins: { data: null, error: null },
      airtable_sync_log: { data: { id: "log-1" }, error: null },
    },
    rpcs: { import_sheet_dates: { data: { new_count: 3, updated_count: 0, new_ids: [] }, error: null } },
  });
  const capCalls: string[] = [];
  const admin = made.deps.admin as unknown as { rpc: (name: string, args?: Record<string, unknown>) => unknown };
  const origRpc = admin.rpc.bind(admin);
  admin.rpc = (name: string, args?: Record<string, unknown>) => {
    if (name === "is_capability_enabled") {
      const cap = String(args?._capability);
      capCalls.push(cap);
      return Promise.resolve({ data: enabled[cap] ?? false, error: null });
    }
    return origRpc(name, args);
  };
  return { ...made, capCalls };
}

const writesOf = (calls: Array<{ table: string; method: string }>) =>
  calls.filter((c) => ["insert", "update", "upsert", "delete"].includes(c.method) || c.table === "rpc:import_sheet_dates");

Deno.test("import-sheet-dates DI: producer without manage_productions -> 403 before any write", async () => {
  const { deps, calls } = producerCapDeps({ producer_can_manage_productions: false, producer_can_manage_cities: true });
  const { inserts } = statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error, "capability_disabled");
  assertEquals(inserts.shows.length + inserts.cities.length, 0);
  assertEquals(writesOf(calls), []);
});

Deno.test("import-sheet-dates DI: producer without manage_cities -> 403 before any write", async () => {
  const { deps, calls } = producerCapDeps({ producer_can_manage_productions: true, producer_can_manage_cities: false });
  const { inserts } = statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error, "capability_disabled");
  assertEquals(inserts.shows.length + inserts.cities.length, 0);
  assertEquals(writesOf(calls), []);
});

Deno.test("import-sheet-dates DI: producer with both capabilities creates and imports", async () => {
  const { deps, capCalls } = producerCapDeps({ producer_can_manage_productions: true, producer_can_manage_cities: true });
  const { inserts } = statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.created_shows, 3);
  assertEquals(body.created_cities, 2);
  assertEquals(inserts.shows.length, 3);
  assertEquals(capCalls.sort(), ["producer_can_manage_cities", "producer_can_manage_productions"]);
});

Deno.test("import-sheet-dates DI: producer dry run stays open without the capabilities", async () => {
  const { deps, capCalls } = producerCapDeps({});
  statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, dry_run: true, create_missing: true }), deps);
  assertEquals(res.status, 200);
  assertEquals(capCalls, []);
});

Deno.test("import-sheet-dates DI: admin create_missing never asks for a capability", async () => {
  const { deps, calls } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null }, airtable_sync_log: { data: { id: "log-1" }, error: null } },
    rpcs: {
      import_sheet_dates: { data: { new_count: 3, updated_count: 0, new_ids: [] }, error: null },
      is_capability_enabled: { data: false, error: null },
    },
  });
  statefulCatalog(deps);
  const res = await handle(sheetReq({ org_id: ORG, rows: NEW_ROWS, create_missing: true }), deps);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).created_shows, 3);
  assertEquals(calls.some((c) => c.table === "rpc:is_capability_enabled"), false);
});

// ── Time zones: "past" is judged in the date's zone (city zone, else workspace zone) ──
// 23:30Z on Jan 15 is 00:30 on Jan 16 in Berlin but 23:30 on Jan 15 in London.
const TZ_ROWS = [
  { program: "Cats", subProgram: "Evening", date: "2026-01-15", city: "London", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 1 },
  { program: "Dogs", subProgram: "Evening", date: "2026-01-15", city: "Hamburg", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 2 },
];
function tzDeps(orgZone: string | null) {
  return makeFakeDeps({
    authUser: { id: "u1" },
    now: new Date("2026-01-15T23:30:00.000Z"),
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      shows: { data: [{ id: "showC1", program: "Cats", sub_program: "Evening" }, { id: "showD1", program: "Dogs", sub_program: "Evening" }], error: null },
      cities: {
        data: [{ id: "cityL", name: "London", time_zone: "Europe/London" }, { id: "cityH", name: "Hamburg", time_zone: null }],
        error: null,
      },
    },
    rpcs: { org_time_zone: { data: orgZone, error: null } },
  });
}

Deno.test("import-sheet-dates DI tz: skip_past keeps a London city date that is still today in London", async () => {
  const { deps, calls } = tzDeps("Europe/Berlin");
  const res = await handle(sheetReq({ org_id: ORG, rows: TZ_ROWS, dry_run: true, skip_past: true }), deps);
  const { plan } = await res.json();
  assertEquals(plan.rows.map((r: { rowIndex: number }) => r.rowIndex), [1]);
  assertEquals(plan.skips, [{ rowIndex: 2, code: "past_date", value: "2026-01-15" }]);
  const rpc = calls.find((c) => c.table === "rpc:org_time_zone");
  assertEquals(rpc?.args[0], { p_org: ORG });
});

Deno.test("import-sheet-dates DI tz: a London workspace keeps both rows (Hamburg has no zone of its own)", async () => {
  const { deps } = tzDeps("Europe/London");
  const { plan } = await (await handle(sheetReq({ org_id: ORG, rows: TZ_ROWS, dry_run: true, skip_past: true }), deps)).json();
  assertEquals(plan.rows.length, 2);
  assertEquals(plan.skips, []);
});
