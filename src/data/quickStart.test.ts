import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import { fetchQuickStartInput, createMainCast, setEveryoneManual, fetchCastAutoFlags } from "./quickStart";

const ORG = "org-1";

function seeds(over: Record<string, unknown> = {}) {
  return {
    shows: { data: [{ id: "s1", main_cast_slots: 2 }, { id: "s2", main_cast_slots: null }], error: null },
    show_dates: {
      data: [{ id: "d1", show_id: "s1", date: "2026-12-10", city_id: "c1", session_1: "19:00", status: "open" }],
      error: null,
    },
    artists: { data: null, error: null, count: 3 },
    cast_city_priority: {
      data: [
        { city_id: "c1", cast: { cast_members: [{ artist: { status: "active" } }] } },
        { city_id: "c2", cast: { cast_members: [{ artist: { status: "inactive" } }] } },
        { city_id: "c3", cast: { cast_members: [] } },
      ],
      error: null,
    },
    bookings: { data: [], error: null },
    booking_audit_log: { data: [], error: null },
    ...over,
  } as never;
}

describe("fetchQuickStartInput", () => {
  it("maps rows and filters every read by org_id", async () => {
    const fake = createFakeSupabase(seeds());
    const out = await fetchQuickStartInput(asSupabase(fake), { orgId: ORG, kind: "production", today: "2026-12-02" });
    expect(out.kind).toBe("production");
    expect(out.activeShowIds).toEqual(["s1", "s2"]);
    expect(out.showMainSlots).toEqual({ s1: 2, s2: null });
    expect(out.dates).toEqual([
      { id: "d1", showId: "s1", date: "2026-12-10", cityId: "c1", session1: "19:00", status: "open" },
    ]);
    expect(out.activeArtistCount).toBe(3);
    expect(out.tier1StaffedCityIds).toEqual(["c1"]);
    expect(out.anyAskSent).toBe(false);
    for (const t of ["shows", "show_dates", "artists", "cast_city_priority", "bookings", "booking_audit_log"]) {
      expect(fake.calls.some((c) => c.table === t && c.method === "eq" && c.args[0] === "org_id" && c.args[1] === ORG)).toBe(true);
    }
    expect(fake.calls.some((c) => c.table === "show_dates" && c.method === "gte" && c.args[1] === "2026-12-02")).toBe(true);
    expect(fake.calls.some((c) => c.table === "cast_city_priority" && c.method === "eq" && c.args[0] === "priority" && c.args[1] === 1)).toBe(true);
  });

  it("asks the database for at most one active member per first-ranked cast", async () => {
    const fake = createFakeSupabase(seeds());
    await fetchQuickStartInput(asSupabase(fake), { orgId: ORG, kind: "staffing", today: "2026-12-02" });
    const prio = fake.calls.filter((c) => c.table === "cast_city_priority");
    expect(prio.some((c) => c.method === "eq" && c.args[0] === "cast.cast_members.artist.status" && c.args[1] === "active")).toBe(true);
    expect(
      prio.some(
        (c) => c.method === "limit" && c.args[0] === 1 &&
          (c.args[1] as { referencedTable?: string } | undefined)?.referencedTable === "cast.cast_members",
      ),
    ).toBe(true);
  });

  it("anyAskSent is true from one audit row and no bookings", async () => {
    const fake = createFakeSupabase(seeds({ booking_audit_log: { data: [{ id: "a1" }], error: null } }));
    const out = await fetchQuickStartInput(asSupabase(fake), { orgId: ORG, kind: "staffing", today: "2026-12-02" });
    expect(out.anyAskSent).toBe(true);
  });

  it("anyAskSent is true from a booking row", async () => {
    const fake = createFakeSupabase(seeds({ bookings: { data: [{ id: "b1" }], error: null } }));
    const out = await fetchQuickStartInput(asSupabase(fake), { orgId: ORG, kind: "staffing", today: "2026-12-02" });
    expect(out.anyAskSent).toBe(true);
  });

  it("throws on a read error", async () => {
    const fake = createFakeSupabase(seeds({ shows: { data: null, error: new Error("boom") } }));
    await expect(
      fetchQuickStartInput(asSupabase(fake), { orgId: ORG, kind: "production", today: "2026-12-02" }),
    ).rejects.toThrow("boom");
  });
});

describe("fetchCastAutoFlags", () => {
  it("reads auto flags for the org", async () => {
    const rows = [{ id: "k1", name: "Everyone", auto_kind: "everyone", auto_sync: true }];
    const fake = createFakeSupabase({ casts: { data: rows, error: null } });
    const out = await fetchCastAutoFlags(asSupabase(fake), { orgId: ORG });
    expect(out).toEqual(rows);
    expect(fake.calls.some((c) => c.table === "casts" && c.method === "eq" && c.args[1] === ORG)).toBe(true);
  });
});

describe("rpc wrappers", () => {
  it("createMainCast passes args and returns the id", async () => {
    const fake = createFakeSupabase({ "rpc:create_main_cast": { data: "cast-9", error: null } });
    const id = await createMainCast(asSupabase(fake), { orgId: ORG, name: "Main", artistIds: ["a1"] });
    expect(id).toBe("cast-9");
    expect(fake.calls.find((c) => c.table === "rpc:create_main_cast")?.args[0]).toEqual({
      p_org: ORG, p_name: "Main", p_artist_ids: ["a1"],
    });
  });

  it("createMainCast rethrows errors", async () => {
    const fake = createFakeSupabase({ "rpc:create_main_cast": { data: null, error: new Error("nope") } });
    await expect(createMainCast(asSupabase(fake), { orgId: ORG, name: "M", artistIds: [] })).rejects.toThrow("nope");
  });

  it("setEveryoneManual passes args and rethrows errors", async () => {
    const ok = createFakeSupabase({});
    await setEveryoneManual(asSupabase(ok), { orgId: ORG });
    expect(ok.calls.find((c) => c.table === "rpc:set_everyone_manual")?.args[0]).toEqual({ p_org: ORG });
    const bad = createFakeSupabase({ "rpc:set_everyone_manual": { data: null, error: new Error("x") } });
    await expect(setEveryoneManual(asSupabase(bad), { orgId: ORG })).rejects.toThrow("x");
  });
});
