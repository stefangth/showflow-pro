import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor, act } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase, type TableSeed } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

function seed(s: Record<string, TableSeed>) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, createFakeSupabase(s));
}

import { useSeasonImport } from "./useSeasonImport";

const ORG = {
  id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false,
  org_kind: "production" as const, org_kind_set_at: null, sample_kind: null,
};

function base(over: Record<string, TableSeed> = {}) {
  seed({
    org_entitlements: { data: [{ feature: "booking_flow", enabled: true }], error: null },
    org_capabilities: { data: [], error: null },
    org_capability_policies: { data: [], error: null },
    show_dates: { data: null, error: null, count: 0 },
    ...over,
  });
}

function render(role: "admin" | "producer", org: typeof ORG | (Omit<typeof ORG, "sample_kind"> & { sample_kind: string }) = ORG, opts?: { inFlow?: boolean }) {
  return renderHookWithProviders(() => useSeasonImport(opts), {
    authOverrides: { currentOrg: org, roles: [role], hasRole: (r) => r === role },
  });
}

async function settled(result: { current: ReturnType<typeof useSeasonImport> }) {
  await waitFor(() => expect(result.current.isLoading).toBe(false));
}

beforeEach(() => {
  localStorage.clear();
  base();
});

describe("useSeasonImport", () => {
  it("is visible for an empty admin org", async () => {
    const { result } = render("admin");
    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  const CONFIGURE = { capability: "producer_can_configure_airtable", enabled: true };
  const SYNC = { capability: "producer_can_trigger_sync", enabled: true };

  it("is visible for a producer with manage_productions and configure_airtable", async () => {
    base({ org_capabilities: { data: [CONFIGURE], error: null } });
    const { result } = render("producer");
    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it("hides for a producer with default rights (no configure_airtable)", async () => {
    const { result } = render("producer");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("offers Airtable to a producer only with trigger_sync", async () => {
    base({ org_capabilities: { data: [CONFIGURE], error: null } });
    const without = render("producer");
    await waitFor(() => expect(without.result.current.visible).toBe(true));
    expect(without.result.current.canAirtable).toBe(false);
    without.unmount();

    base({ org_capabilities: { data: [CONFIGURE, SYNC], error: null } });
    const withSync = render("producer");
    await waitFor(() => expect(withSync.result.current.canAirtable).toBe(true));
  });

  it("always offers Airtable to an admin", async () => {
    const { result } = render("admin");
    await waitFor(() => expect(result.current.visible).toBe(true));
    expect(result.current.canAirtable).toBe(true);
  });

  it("hides for a producer without manage_productions", async () => {
    base({ org_capabilities: { data: [{ capability: "producer_can_manage_productions", enabled: false }, { capability: "producer_can_configure_airtable", enabled: true }], error: null } });
    const { result } = render("producer");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides for a producer without manage_cities", async () => {
    base({ org_capabilities: { data: [{ capability: "producer_can_manage_cities", enabled: false }, CONFIGURE], error: null } });
    const { result } = render("producer");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides in a sample org", async () => {
    const { result } = render("admin", { ...ORG, sample_kind: "production_en" });
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides in a demo org", async () => {
    const { result } = render("admin", { ...ORG, is_demo: true });
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides when booking is off", async () => {
    base({ org_entitlements: { data: [{ feature: "booking_flow", enabled: false }], error: null } });
    const { result } = render("admin");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides when the org already has dates", async () => {
    base({ show_dates: { data: null, error: null, count: 3 } });
    const { result } = render("admin");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("stays visible with dates while the flow is mid way", async () => {
    base({ show_dates: { data: null, error: null, count: 3 } });
    const { result } = render("admin", ORG, { inFlow: true });
    await waitFor(() => expect(result.current.visible).toBe(true));
  });

  it("hides after dismiss", async () => {
    const { result } = render("admin");
    await waitFor(() => expect(result.current.visible).toBe(true));
    act(() => result.current.dismiss());
    await waitFor(() => expect(result.current.visible).toBe(false));
  });
});
