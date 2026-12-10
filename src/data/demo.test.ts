import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import {
  createDemoOrg,
  resetDemoOrg,
  wipeDemoOrg,
  fetchCapturedSends,
  fetchDemoState,
  updateDemoState,
  runCue,
  fetchSandboxLinks,
  createSandboxLink,
  revokeSandboxLink,
  fetchSandboxSnapshot,
  DemoOpsError,
} from "@/data/demo";

describe("resetDemoOrg", () => {
  it("invokes demo-ops with action reset, org_id, and volume", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await resetDemoOrg(fake as never, { orgId: "o1", volume: "full" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      // resetState defaults to false (the rail volume toggle keeps the rep's place).
      args: [{ action: "reset", org_id: "o1", volume: "full", reset_state: false }],
    });
  });

  it("passes reset_state true for a new-prospect restart", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await resetDemoOrg(fake as never, { orgId: "o1", volume: "small", resetState: true });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "reset", org_id: "o1", volume: "small", reset_state: true }],
    });
  });

  it("sends the seed language", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await resetDemoOrg(fake as never, { orgId: "o1", volume: "full", lang: "de" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "reset", org_id: "o1", volume: "full", reset_state: false, lang: "de" }],
    });
  });

  it("throws when demo-ops returns a payload error", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { error: "not_a_demo_org" }, error: null },
    });
    await expect(resetDemoOrg(fake as never, { orgId: "o1", volume: "small" })).rejects.toThrow(
      "not_a_demo_org",
    );
  });

  it("throws on a transport error", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: null, error: { message: "network" } },
    });
    await expect(resetDemoOrg(fake as never, { orgId: "o1", volume: "small" })).rejects.toBeTruthy();
  });
});

describe("runCue error codes", () => {
  const httpError = (status: number, body: unknown) =>
    Object.assign(new Error("Edge Function returned a non-2xx status code"), {
      context: new Response(JSON.stringify(body), { status }),
    });

  it("carries the demo-ops error code from a non-2xx body", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: null, error: httpError(409, { error: "draft_not_issuable" }) },
    });
    const err = await runCue(fake as never, { orgId: "o1", cueId: "issue_hire_order", lang: "en" }).catch((e) => e);
    expect(err).toBeInstanceOf(DemoOpsError);
    expect((err as DemoOpsError).code).toBe("draft_not_issuable");
  });

  it("keeps the original message for other codes", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: null, error: httpError(500, { error: "missing_letterhead" }) },
    });
    const err = await runCue(fake as never, { orgId: "o1", cueId: "issue_hire_order", lang: "en" }).catch((e) => e);
    expect((err as Error).message).toBe("Edge Function returned a non-2xx status code");
    expect((err as DemoOpsError).code).toBe("missing_letterhead");
  });

  it("has no code when the body is not readable", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: null, error: new Error("network") },
    });
    const err = await runCue(fake as never, { orgId: "o1", cueId: "fill_date", lang: "en" }).catch((e) => e);
    expect((err as Error).message).toBe("network");
    expect((err as DemoOpsError).code).toBeUndefined();
  });
});

describe("wipeDemoOrg", () => {
  it("invokes demo-ops with action wipe and no volume", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await wipeDemoOrg(fake as never, { orgId: "o1" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "wipe", org_id: "o1" }],
    });
  });
});

describe("createDemoOrg", () => {
  it("provisions the org first, then flags and seeds it via demo-ops", async () => {
    const fake = createFakeSupabase({
      "fn:provision-org": { data: { org_id: "org-new" }, error: null },
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    const orgId = await createDemoOrg(fake as never, {
      name: "Demo Org",
      slug: "demo-org",
      adminEmail: "admin@example.com",
      appOrigin: "https://app.showflow.pro",
      volume: "full",
    });
    expect(orgId).toBe("org-new");
    expect(fake.calls).toContainEqual({
      table: "fn:provision-org",
      method: "invoke",
      args: [
        {
          name: "Demo Org",
          slug: "demo-org",
          admin_email: "admin@example.com",
          role: "admin",
          app_origin: "https://app.showflow.pro",
          entitlements: { hire_orders: true, booking_flow: true },
        },
      ],
    });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "flag_and_seed", org_id: "org-new", volume: "full" }],
    });
  });

  it("best-effort deletes the just-provisioned org and rethrows if flag_and_seed fails", async () => {
    const fake = createFakeSupabase({
      "fn:provision-org": { data: { org_id: "org-new" }, error: null },
      "fn:demo-ops": { data: { error: "seed failed" }, error: null },
      "rpc:delete_org": { data: null, error: null },
    });
    await expect(
      createDemoOrg(fake as never, {
        name: "Demo Org",
        slug: "demo-org",
        adminEmail: "admin@example.com",
        appOrigin: "https://app.showflow.pro",
        volume: "full",
      }),
    ).rejects.toThrow("seed failed");
    // The half-baked org is cleaned up.
    expect(fake.calls).toContainEqual({
      table: "rpc:delete_org",
      method: "rpc",
      args: [{ p_org: "org-new" }],
    });
  });
});

describe("fetchCapturedSends", () => {
  it("reads demo_captured_sends for the org, newest-first", async () => {
    const fake = createFakeSupabase({
      demo_captured_sends: {
        data: [{ id: "c1", org_id: "o1", kind: "email", subject: "Hi" }],
        error: null,
      },
    });
    const rows = await fetchCapturedSends(fake as never, "o1");
    expect(rows[0].subject).toBe("Hi");
    expect(fake.calls).toContainEqual({ table: "demo_captured_sends", method: "eq", args: ["org_id", "o1"] });
    expect(fake.calls).toContainEqual({
      table: "demo_captured_sends",
      method: "order",
      args: ["created_at", { ascending: false }],
    });
  });

  it("returns [] when there are no rows", async () => {
    const fake = createFakeSupabase({ demo_captured_sends: { data: null, error: null } });
    expect(await fetchCapturedSends(fake as never, "o1")).toEqual([]);
  });

  it("throws on a supabase error", async () => {
    const fake = createFakeSupabase({ demo_captured_sends: { data: null, error: { message: "boom" } } });
    await expect(fetchCapturedSends(fake as never, "o1")).rejects.toBeTruthy();
  });
});

describe("fetchDemoState", () => {
  it("reads the demo_state row for the org", async () => {
    const fake = createFakeSupabase({
      demo_state: {
        data: {
          org_id: "o1",
          volume: "full",
          prospect_label: "Acme",
          sim_now: null,
          current_scene_id: "scene-1",
          script_id: "script-1",
          updated_at: "2026-08-17T00:00:00Z",
        },
        error: null,
      },
    });
    const row = await fetchDemoState(fake as never, "o1");
    expect(row?.prospect_label).toBe("Acme");
    expect(fake.calls).toContainEqual({ table: "demo_state", method: "eq", args: ["org_id", "o1"] });
    expect(fake.calls).toContainEqual({ table: "demo_state", method: "maybeSingle", args: [] });
  });

  it("returns null when there is no row", async () => {
    const fake = createFakeSupabase({ demo_state: { data: null, error: null } });
    expect(await fetchDemoState(fake as never, "o1")).toBeNull();
  });

  it("throws on a supabase error", async () => {
    const fake = createFakeSupabase({ demo_state: { data: null, error: { message: "boom" } } });
    await expect(fetchDemoState(fake as never, "o1")).rejects.toBeTruthy();
  });
});

describe("updateDemoState", () => {
  it("upserts demo_state with the patch and org_id, conflict target org_id", async () => {
    const fake = createFakeSupabase({ demo_state: { data: null, error: null } });
    await updateDemoState(fake as never, { orgId: "o1", patch: { volume: "small", prospect_label: "Acme" } });
    expect(fake.calls).toContainEqual({
      table: "demo_state",
      method: "upsert",
      args: [{ org_id: "o1", volume: "small", prospect_label: "Acme" }, { onConflict: "org_id" }],
    });
  });

  it("throws on upsert error", async () => {
    const fake = createFakeSupabase({ demo_state: { data: null, error: { message: "boom" } } });
    await expect(updateDemoState(fake as never, { orgId: "o1", patch: { volume: "full" } })).rejects.toBeTruthy();
  });
});

describe("runCue", () => {
  it("passes the issued order id, number and recipient name through", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": {
        data: { ok: true, affected: 1, order_id: "ho1", order_no: "HO-2026-0042", recipient_name: "Mara Lindqvist" },
        error: null,
      },
    });
    await expect(runCue(fake as never, { orgId: "o1", cueId: "issue_hire_order", lang: "en" })).resolves.toEqual({
      affected: 1,
      orderId: "ho1",
      orderNo: "HO-2026-0042",
      recipientName: "Mara Lindqvist",
    });
  });

  it("invokes demo-ops with action cue, org_id, and cue_id", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await runCue(fake as never, { orgId: "o1", cueId: "cue-1", lang: "de" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "cue", org_id: "o1", cue_id: "cue-1", lang: "de" }],
    });
  });

  it("runCue resolves the affected count", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true, affected: 0, reason: "already_done" }, error: null },
    });
    await expect(runCue(fake as never, { orgId: "o1", cueId: "fill_date", lang: "en" })).resolves.toEqual({
      affected: 0,
      reason: "already_done",
    });
  });

  it("throws when demo-ops returns a payload error", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { error: "no_cue" }, error: null },
    });
    await expect(runCue(fake as never, { orgId: "o1", cueId: "bad", lang: "en" })).rejects.toThrow("no_cue");
  });
});

describe("fetchSandboxLinks", () => {
  it("reads demo_sandbox_links for the org, newest-first", async () => {
    const fake = createFakeSupabase({
      demo_sandbox_links: {
        data: [
          {
            id: "l1",
            org_id: "o1",
            token: "tok-1",
            expires_at: "2026-08-24T00:00:00Z",
            revoked_at: null,
            created_by: "u1",
            created_at: "2026-08-17T00:00:00Z",
          },
        ],
        error: null,
      },
    });
    const rows = await fetchSandboxLinks(fake as never, "o1");
    expect(rows[0].token).toBe("tok-1");
    expect(fake.calls).toContainEqual({ table: "demo_sandbox_links", method: "eq", args: ["org_id", "o1"] });
    expect(fake.calls).toContainEqual({
      table: "demo_sandbox_links",
      method: "order",
      args: ["created_at", { ascending: false }],
    });
  });

  it("returns [] when there are no rows", async () => {
    const fake = createFakeSupabase({ demo_sandbox_links: { data: null, error: null } });
    expect(await fetchSandboxLinks(fake as never, "o1")).toEqual([]);
  });

  it("throws on a supabase error", async () => {
    const fake = createFakeSupabase({ demo_sandbox_links: { data: null, error: { message: "boom" } } });
    await expect(fetchSandboxLinks(fake as never, "o1")).rejects.toBeTruthy();
  });
});

describe("createSandboxLink", () => {
  it("invokes demo-ops with action link_create and org_id, returning token + expires_at", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true, token: "tok-new", expires_at: "2026-08-24T00:00:00Z" }, error: null },
    });
    const result = await createSandboxLink(fake as never, "o1");
    expect(result).toEqual({ token: "tok-new", expires_at: "2026-08-24T00:00:00Z" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "link_create", org_id: "o1" }],
    });
  });

  it("throws when demo-ops returns a payload error", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { error: "not_a_demo_org" }, error: null },
    });
    await expect(createSandboxLink(fake as never, "o1")).rejects.toThrow("not_a_demo_org");
  });
});

describe("revokeSandboxLink", () => {
  it("invokes demo-ops with action link_revoke, org_id, and token", async () => {
    const fake = createFakeSupabase({
      "fn:demo-ops": { data: { ok: true }, error: null },
    });
    await revokeSandboxLink(fake as never, { orgId: "o1", token: "tok-1" });
    expect(fake.calls).toContainEqual({
      table: "fn:demo-ops",
      method: "invoke",
      args: [{ action: "link_revoke", org_id: "o1", token: "tok-1" }],
    });
  });
});

describe("fetchSandboxSnapshot", () => {
  it("invokes sandbox-view with the token and returns the body on success", async () => {
    const snapshot = {
      org: { label: "Acme", volume: "full" },
      generatedAt: "2026-08-17T00:00:00Z",
      kpis: { upcomingDates: 3, confirmedBookings: 5, fillRate: 80, hireOrdersIssued: 2 },
      shows: [{ label: "Hamlet" }],
      dates: [],
      bookingsByStatus: { confirmed: 5 },
      hireOrders: [],
    };
    const fake = createFakeSupabase({
      "fn:sandbox-view": { data: { ok: true, snapshot }, error: null },
    });
    const result = await fetchSandboxSnapshot(fake as never, "tok-1");
    expect(result).toEqual({ ok: true, snapshot });
    expect(fake.calls).toContainEqual({
      table: "fn:sandbox-view",
      method: "invoke",
      args: [{ token: "tok-1" }],
    });
  });

  it("recovers the ok:false reason from a non-2xx error's context, without throwing", async () => {
    const fake = createFakeSupabase({
      "fn:sandbox-view": {
        data: null,
        error: { context: { json: async () => ({ ok: false, reason: "expired" }) } },
      },
    });
    const result = await fetchSandboxSnapshot(fake as never, "tok-expired");
    expect(result).toEqual({ ok: false, reason: "expired" });
  });

  it("falls back to a generic not_found reason when the error has no context", async () => {
    const fake = createFakeSupabase({
      "fn:sandbox-view": { data: null, error: { message: "network" } },
    });
    const result = await fetchSandboxSnapshot(fake as never, "tok-bad");
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("cueTargetSeeds", () => {
  const targets = { artist_accepts_offer: "b1", lapse_offers: ["b2", "b3"], fill_date: "d9" };

  it("maps each cue", async () => {
    const { cueTargetSeeds } = await import("@/data/demo");
    expect(cueTargetSeeds("artist_accepts_offer", targets)).toEqual({ bookingIds: ["b1"], showDateIds: [] });
    expect(cueTargetSeeds("run_clock_to_1700", targets)).toEqual({ bookingIds: ["b2", "b3"], showDateIds: [] });
    expect(cueTargetSeeds("fill_date", targets)).toEqual({ bookingIds: [], showDateIds: ["d9"] });
    expect(cueTargetSeeds("drop_notifications", targets)).toEqual({ bookingIds: [], showDateIds: [] });
    expect(cueTargetSeeds("issue_hire_order", targets)).toEqual({ bookingIds: [], showDateIds: [] });
  });

  it("drops junk", async () => {
    const { cueTargetSeeds } = await import("@/data/demo");
    expect(cueTargetSeeds("run_clock_to_1700", { lapse_offers: [1, "b2", null] })).toEqual({ bookingIds: ["b2"], showDateIds: [] });
    expect(cueTargetSeeds("fill_date", null)).toEqual({ bookingIds: [], showDateIds: [] });
    expect(cueTargetSeeds("artist_accepts_offer", { artist_accepts_offer: 7 })).toEqual({ bookingIds: [], showDateIds: [] });
  });

  it("drops ids that could break a PostgREST filter", async () => {
    const { cueTargetSeeds } = await import("@/data/demo");
    const uuid = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
    expect(cueTargetSeeds("run_clock_to_1700", { lapse_offers: [uuid, "b2,id.neq.x", "b3)"] })).toEqual({
      bookingIds: [uuid],
      showDateIds: [],
    });
  });
});

describe("fetchCueHighlightIds", () => {
  it("unions bookings and dates", async () => {
    const { fetchCueHighlightIds } = await import("@/data/demo");
    const fake = createFakeSupabase({
      demo_state: { data: { org_id: "o1", cue_targets: { lapse_offers: ["b2", "b3"] } }, error: null },
      bookings: { data: [{ id: "b2", show_date_id: "d1" }, { id: "b3", show_date_id: "d2" }], error: null },
    });
    const ids = await fetchCueHighlightIds(fake as never, "o1", "run_clock_to_1700");
    expect([...ids].sort()).toEqual(["b2", "b3", "d1", "d2"]);
    expect(fake.calls).toContainEqual({ table: "bookings", method: "eq", args: ["org_id", "o1"] });
  });

  it("skips the bookings read for spot-only cues", async () => {
    const { fetchCueHighlightIds } = await import("@/data/demo");
    const fake = createFakeSupabase({
      demo_state: { data: { org_id: "o1", cue_targets: { lapse_offers: ["b2"] } }, error: null },
    });
    expect(await fetchCueHighlightIds(fake as never, "o1", "drop_notifications")).toEqual([]);
    expect(fake.calls.some((c) => c.table === "bookings")).toBe(false);
  });
});
