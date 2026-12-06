import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { SeasonPlan } from "@/lib/seasonImport/preview";
import {
  previewSheetSeason, commitSheetSeason, previewAirtableSeason, commitAirtableSeason,
  previewArtistList, commitArtistList,
} from "./seasonImport";

const asClient = (f: ReturnType<typeof createFakeSupabase>) => f as unknown as SupabaseClient<Database>;

const emptyPlan: SeasonPlan = {
  rowsRead: 0, shows: [], cities: [], venues: [], rows: [], skips: [], newDates: 0, updatedDates: 0,
};

describe("previewSheetSeason", () => {
  it("sends dry_run, create_missing, skip_past and returns data.plan", async () => {
    const fake = createFakeSupabase({ "fn:import-sheet-dates": { data: { plan: emptyPlan }, error: null } });
    const rows = [{ program: "A", subProgram: "X", date: "2027-01-01", city: "Berlin", session_1: null, session_2: null, session_3: null, venue: null, rowIndex: 2 }];
    const out = await previewSheetSeason(asClient(fake), "org-1", rows);
    expect(out).toEqual(emptyPlan);
    expect(fake.calls).toContainEqual({
      table: "fn:import-sheet-dates", method: "invoke",
      args: [{ org_id: "org-1", rows, dry_run: true, create_missing: true, skip_past: true }],
    });
  });

  it("throws the invoke error", async () => {
    const fake = createFakeSupabase({ "fn:import-sheet-dates": { data: null, error: new Error("boom") } });
    await expect(previewSheetSeason(asClient(fake), "org-1", [])).rejects.toThrow("boom");
  });
});

describe("commitSheetSeason", () => {
  it("sends create_missing and skip_past without dry_run", async () => {
    const result = { processed: 1, new_dates: 1, updated: 0, held: 0, tiers_opened: 0, created_shows: 1, created_cities: 1 };
    const fake = createFakeSupabase({ "fn:import-sheet-dates": { data: result, error: null } });
    const out = await commitSheetSeason(asClient(fake), "org-1", []);
    expect(out).toEqual(result);
    expect(fake.calls).toContainEqual({
      table: "fn:import-sheet-dates", method: "invoke",
      args: [{ org_id: "org-1", rows: [], create_missing: true, skip_past: true }],
    });
  });
});

describe("previewAirtableSeason", () => {
  it("invokes airtable-poll with dry_run and returns the plan", async () => {
    const fake = createFakeSupabase({ "fn:airtable-poll": { data: { plan: emptyPlan }, error: null } });
    expect(await previewAirtableSeason(asClient(fake), "org-1")).toEqual(emptyPlan);
    expect(fake.calls).toContainEqual({ table: "fn:airtable-poll", method: "invoke", args: [{ org_id: "org-1", dry_run: true }] });
  });
});

describe("commitAirtableSeason", () => {
  const plan: SeasonPlan = {
    ...emptyPlan,
    shows: [
      { key: "a|x", program: "A", subProgram: "X", showId: "s1", dateCount: 1 },
      { key: "b|y", program: "B", subProgram: "Y", showId: null, dateCount: 1 },
    ],
    cities: [
      { key: "berlin", name: "Berlin", cityId: "c1" },
      { key: "wien", name: "Wien", cityId: null },
    ],
  };

  it("creates only new shows and cities, enables sync, then polls without dry_run", async () => {
    const fake = createFakeSupabase({ "fn:airtable-poll": { data: { ok: true, orgs_synced: 1, result: null }, error: null } });
    await commitAirtableSeason(asClient(fake), "org-1", plan, [], []);

    const inserts = fake.calls.filter((c) => c.method === "insert");
    const showInsert = inserts.find((c) => c.table === "shows");
    const cityInsert = inserts.find((c) => c.table === "cities");
    expect(showInsert?.args[0]).toEqual([expect.objectContaining({ program: "B", sub_program: "Y", airtable_program_key: "B|Y" })]);
    expect(cityInsert?.args[0]).toEqual([expect.objectContaining({ name: "Wien", airtable_city_key: "wien" })]);

    const upsert = fake.calls.find((c) => c.table === "app_settings" && c.method === "upsert");
    expect(upsert?.args[0]).toEqual({ org_id: "org-1", key: "airtable_sync_enabled", value: true });

    const poll = fake.calls.filter((c) => c.table === "fn:airtable-poll");
    expect(poll).toHaveLength(1);
    expect(poll[0].args[0]).toEqual({ org_id: "org-1" });

    const order = fake.calls.map((c) => `${c.table}:${c.method}`);
    expect(order.indexOf("app_settings:upsert")).toBeLessThan(order.indexOf("fn:airtable-poll:invoke"));
  });

  it("links an existing unlinked city instead of creating it", async () => {
    const fake = createFakeSupabase({ "fn:airtable-poll": { data: { ok: true }, error: null } });
    await commitAirtableSeason(asClient(fake), "org-1", plan, [], [{ id: "c9", name: "wien", airtable_city_key: null }]);
    expect(fake.calls.some((c) => c.table === "cities" && c.method === "update")).toBe(true);
    expect(fake.calls.some((c) => c.table === "cities" && c.method === "insert")).toBe(false);
  });
});

describe("previewArtistList", () => {
  const csv = "Name,Email\nAnna,anna@example.com\nBen,ben@example.com\n";
  it("marks a known email skipped_existing", async () => {
    const fake = createFakeSupabase({ "fn:fetch-remote-sheet": { data: { csv }, error: null } });
    const out = await previewArtistList(asClient(fake), "org-1", "https://example.com/s.csv", new Set(["Anna@example.com"]));
    expect(out.newCount).toBe(1);
    expect(out.alreadyHere).toBe(1);
    expect(out.errors).toBe(0);
    expect(out.rows.map((r) => r.status)).toEqual(["skipped_existing", "new"]);
  });
});

describe("commitArtistList", () => {
  it("sends only the new rows to bulk_import_artists", async () => {
    const fake = createFakeSupabase({ "rpc:bulk_import_artists": { data: [], error: null } });
    await commitArtistList(asClient(fake), "org-1", [
      { index: 0, values: { name: "A", email: "a@example.com", phone: null, bio: null }, status: "skipped_existing" },
      { index: 1, values: { name: "B", email: "b@example.com", phone: null, bio: null }, status: "new" },
    ]);
    expect(fake.calls).toContainEqual({
      table: "rpc:bulk_import_artists", method: "rpc",
      args: [{ p_org: "org-1", p_rows: [{ index: 1, name: "B", email: "b@example.com", phone: null, bio: null }] }],
    });
  });
});
