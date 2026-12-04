import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import { openSample, leaveSample, fetchSampleInfo, fetchSampleAvailable } from "./sample";

describe("sample data access", () => {
  it("openSample calls open_sample and returns the id", async () => {
    const fake = createFakeSupabase({ "rpc:open_sample": { data: "sample-1", error: null } });
    const id = await openSample(asSupabase(fake), { fromOrgId: "o1", lang: "de" });
    expect(id).toBe("sample-1");
    expect(fake.calls).toContainEqual({ table: "rpc:open_sample", method: "rpc", args: [{ p_from_org: "o1", p_lang: "de" }] });
  });
  it("openSample throws on error", async () => {
    const fake = createFakeSupabase({ "rpc:open_sample": { data: null, error: { message: "boom" } } });
    await expect(openSample(asSupabase(fake), { fromOrgId: "o1", lang: "en" })).rejects.toBeTruthy();
  });
  it("leaveSample calls leave_sample", async () => {
    const fake = createFakeSupabase({ "rpc:leave_sample": { data: null, error: null } });
    await leaveSample(asSupabase(fake));
    expect(fake.calls.some((c) => c.table === "rpc:leave_sample")).toBe(true);
  });
  it("fetchSampleInfo maps the row", async () => {
    const fake = createFakeSupabase({
      "rpc:sample_info": { data: [{ kind: "staffing", lang: "de", artist_user_id: "u1", artist_name: "Lena" }], error: null },
    });
    expect(await fetchSampleInfo(asSupabase(fake), { orgId: "s" })).toEqual({
      kind: "staffing", lang: "de", artistUserId: "u1", artistName: "Lena",
    });
  });
  it("fetchSampleInfo returns null for no row", async () => {
    const fake = createFakeSupabase({ "rpc:sample_info": { data: [], error: null } });
    expect(await fetchSampleInfo(asSupabase(fake), { orgId: "s" })).toBeNull();
  });
  it("fetchSampleAvailable asks sample_available for the kind and language", async () => {
    const fake = createFakeSupabase({ "rpc:sample_available": { data: true, error: null } });
    expect(await fetchSampleAvailable(asSupabase(fake), { kind: "staffing", lang: "de" })).toBe(true);
    expect(fake.calls).toContainEqual({ table: "rpc:sample_available", method: "rpc", args: [{ p_kind: "staffing", p_lang: "de" }] });
  });
  it("fetchSampleAvailable is false for anything but true", async () => {
    const fake = createFakeSupabase({ "rpc:sample_available": { data: null, error: null } });
    expect(await fetchSampleAvailable(asSupabase(fake), { kind: "production", lang: "en" })).toBe(false);
  });
  it("fetchSampleAvailable throws on error", async () => {
    const fake = createFakeSupabase({ "rpc:sample_available": { data: null, error: { message: "boom" } } });
    await expect(fetchSampleAvailable(asSupabase(fake), { kind: "production", lang: "en" })).rejects.toBeTruthy();
  });
});
