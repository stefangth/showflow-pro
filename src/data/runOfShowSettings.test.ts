import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import {
  countLiveRunOfShowShareLinks,
  fetchRunOfShowSettings,
  revokeAllRunOfShowShareLinks,
  saveRunOfShowSetting,
} from "./runOfShowSettings";

const ORG = "org-1";

describe("fetchRunOfShowSettings", () => {
  it("reads all four keys in one query, scoped to the org and the platform default", async () => {
    const fake = createFakeSupabase({ app_settings: { data: [], error: null } });
    await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG });
    expect(fake.calls.filter((c) => c.method === "from")).toHaveLength(1);
    expect(fake.calls).toContainEqual({
      table: "app_settings",
      method: "in",
      args: ["key", ["run_of_show_columns", "run_of_show_defaults", "run_of_show_share_links", "run_of_show_artist_access"]],
    });
    expect(fake.calls).toContainEqual({ table: "app_settings", method: "or", args: [`org_id.eq.${ORG},org_id.is.null`] });
  });

  it("answers the code defaults when nothing is stored", async () => {
    const fake = createFakeSupabase({ app_settings: { data: [], error: null } });
    expect(await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG })).toEqual({
      columns: null,
      builtin: {},
      defaults: { itemSeconds: 300, shareExpiry: "day_after" },
      shareLinks: true,
      artistAccess: true,
    });
  });

  it("lets the org row win over the platform default, per key", async () => {
    const fake = createFakeSupabase({
      app_settings: {
        data: [
          { org_id: null, key: "run_of_show_share_links", value: false },
          { org_id: ORG, key: "run_of_show_share_links", value: true },
          { org_id: null, key: "run_of_show_artist_access", value: false },
          { org_id: ORG, key: "run_of_show_defaults", value: { item_seconds: 120, share_expiry: "show_day" } },
          { org_id: ORG, key: "run_of_show_columns", value: [{ key: "a", label: "Cue", width: 160, visible: true }] },
        ],
        error: null,
      },
    });
    expect(await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG })).toEqual({
      columns: [{ key: "a", label: "Cue", width: 160, visible: true }],
      builtin: {},
      defaults: { itemSeconds: 120, shareExpiry: "show_day" },
      shareLinks: true,
      artistAccess: false,
    });
  });

  it("falls through a JSON null org value to the platform default", async () => {
    const fake = createFakeSupabase({
      app_settings: {
        data: [
          { org_id: ORG, key: "run_of_show_share_links", value: null },
          { org_id: null, key: "run_of_show_share_links", value: false },
        ],
        error: null,
      },
    });
    expect((await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG })).shareLinks).toBe(false);
  });

  it("falls back on a malformed stored value", async () => {
    const fake = createFakeSupabase({
      app_settings: { data: [{ org_id: ORG, key: "run_of_show_columns", value: "nope" }], error: null },
    });
    expect((await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG })).columns).toBeNull();
  });

  it("reads the object shape into columns and builtin", async () => {
    const fake = createFakeSupabase({
      app_settings: {
        data: [
          {
            org_id: ORG,
            key: "run_of_show_columns",
            value: {
              columns: [{ key: "a", label: "Cue", width: 160, visible: false }],
              builtin: { title: { label: "Act" }, artists: { visible: false } },
            },
          },
        ],
        error: null,
      },
    });
    const settings = await fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG });
    expect(settings.columns).toEqual([{ key: "a", label: "Cue", width: 160, visible: false }]);
    expect(settings.builtin).toEqual({ title: { label: "Act" }, artists: { visible: false } });
  });

  it("throws a read error", async () => {
    const err = new Error("boom");
    const fake = createFakeSupabase({ app_settings: { data: null, error: err } });
    await expect(fetchRunOfShowSettings(asSupabase(fake), { orgId: ORG })).rejects.toBe(err);
  });
});

describe("saveRunOfShowSetting", () => {
  it("upserts the org row for one key", async () => {
    const fake = createFakeSupabase({ app_settings: { data: null, error: null } });
    await saveRunOfShowSetting(asSupabase(fake), { orgId: ORG, key: "run_of_show_share_links", value: false });
    expect(fake.calls).toContainEqual({
      table: "app_settings",
      method: "upsert",
      args: [{ org_id: ORG, key: "run_of_show_share_links", value: false }, { onConflict: "org_id,key" }],
    });
  });

  it("throws a write error", async () => {
    const err = new Error("run_of_show_setting_invalid");
    const fake = createFakeSupabase({ app_settings: { data: null, error: err } });
    await expect(
      saveRunOfShowSetting(asSupabase(fake), { orgId: ORG, key: "run_of_show_columns", value: [] }),
    ).rejects.toBe(err);
  });
});

describe("countLiveRunOfShowShareLinks", () => {
  const now = new Date("2026-12-16T10:00:00Z");

  it("counts the org's unrevoked, unexpired links with a head query", async () => {
    const fake = createFakeSupabase({ run_of_show_share_links: { data: null, error: null, count: 3 } });
    expect(await countLiveRunOfShowShareLinks(asSupabase(fake), { orgId: ORG, now })).toBe(3);
    expect(fake.calls).toContainEqual({
      table: "run_of_show_share_links",
      method: "select",
      args: ["id", { count: "exact", head: true }],
    });
    expect(fake.calls).toContainEqual({ table: "run_of_show_share_links", method: "eq", args: ["org_id", ORG] });
    expect(fake.calls).toContainEqual({ table: "run_of_show_share_links", method: "is", args: ["revoked_at", null] });
    expect(fake.calls).toContainEqual({
      table: "run_of_show_share_links",
      method: "gt",
      args: ["expires_at", now.toISOString()],
    });
  });

  it("answers 0 when there is no count", async () => {
    const fake = createFakeSupabase({ run_of_show_share_links: { data: null, error: null } });
    expect(await countLiveRunOfShowShareLinks(asSupabase(fake), { orgId: ORG, now })).toBe(0);
  });
});

describe("revokeAllRunOfShowShareLinks", () => {
  it("calls the RPC with the org and returns the count", async () => {
    const fake = createFakeSupabase({ "rpc:revoke_run_of_show_share_links": { data: 4, error: null } });
    expect(await revokeAllRunOfShowShareLinks(asSupabase(fake), { orgId: ORG })).toBe(4);
    expect(fake.calls).toContainEqual({
      table: "rpc:revoke_run_of_show_share_links",
      method: "rpc",
      args: [{ p_org: ORG }],
    });
  });

  it("throws the RPC error", async () => {
    const err = { message: "run_of_show_forbidden", code: "42501" };
    const fake = createFakeSupabase({ "rpc:revoke_run_of_show_share_links": { data: null, error: err } });
    await expect(revokeAllRunOfShowShareLinks(asSupabase(fake), { orgId: ORG })).rejects.toBe(err);
  });
});
