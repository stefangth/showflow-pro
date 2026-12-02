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

import { useQuickStart } from "./useQuickStart";

const ORG_ID = "org-1";
const ORG = { id: ORG_ID, name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };

const BOOKING_ON = { data: [{ feature: "booking_flow", enabled: true }], error: null };

function base(over: Record<string, TableSeed> = {}) {
  seed({
    org_entitlements: BOOKING_ON,
    org_capabilities: { data: [], error: null },
    org_capability_policies: { data: [], error: null },
    shows: { data: [], error: null },
    show_dates: { data: [], error: null },
    artists: { data: null, error: null, count: 0 },
    cast_city_priority: { data: [], error: null },
    bookings: { data: [], error: null },
    booking_audit_log: { data: [], error: null },
    ...over,
  });
}

function render(role: "admin" | "producer", org = ORG) {
  return renderHookWithProviders(() => useQuickStart(), {
    authOverrides: { currentOrg: org, roles: [role], hasRole: (r) => r === role },
  });
}

async function settled(result: { current: ReturnType<typeof useQuickStart> }) {
  await waitFor(() => expect(result.current.isLoading).toBe(false));
}

beforeEach(() => {
  localStorage.clear();
  base();
});

describe("useQuickStart visible", () => {
  it("admin sees the card", async () => {
    const { result } = render("admin");
    await settled(result);
    expect(result.current.visible).toBe(true);
  });

  it("producer with all four capabilities sees the card", async () => {
    const { result } = render("producer");
    await settled(result);
    expect(result.current.visible).toBe(true);
  });

  it.each(["manage_productions", "manage_show_dates", "manage_casts", "run_offer_engine"])(
    "producer without %s does not",
    async (action) => {
      base({ org_capabilities: { data: [{ capability: `producer_can_${action}`, enabled: false }], error: null } });
      const { result } = render("producer");
      await settled(result);
      expect(result.current.visible).toBe(false);
    },
  );

  it("hides without the booking_flow entitlement", async () => {
    base({ org_entitlements: { data: [{ feature: "booking_flow", enabled: false }], error: null } });
    const { result } = render("admin");
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("hides in a demo org", async () => {
    const { result } = render("admin", { ...ORG, is_demo: true });
    await settled(result);
    expect(result.current.visible).toBe(false);
  });

  it("an org that had already asked before this browser saw the card never sees it", async () => {
    base({ bookings: { data: [{ id: "b1" }], error: null } });
    const { result } = render("admin");
    await waitFor(() => expect(result.current.model?.firstAskSent).toBe(true));
    expect(result.current.visible).toBe(false);
  });

  it("seen unsent, then sent: stays visible until dismissed", async () => {
    const first = render("admin");
    await settled(first.result);
    expect(first.result.current.visible).toBe(true);
    first.unmount();

    base({ bookings: { data: [{ id: "b1" }], error: null } });
    const { result } = render("admin");
    await waitFor(() => expect(result.current.model?.firstAskSent).toBe(true));
    expect(result.current.visible).toBe(true);
    act(() => result.current.dismiss());
    await waitFor(() => expect(result.current.visible).toBe(false));
  });

  it("the seen-unsent mark is per org", async () => {
    const first = render("admin");
    await settled(first.result);
    first.unmount();

    base({ bookings: { data: [{ id: "b1" }], error: null } });
    const { result } = render("admin", { ...ORG, id: "org-2" });
    await waitFor(() => expect(result.current.model?.firstAskSent).toBe(true));
    expect(result.current.visible).toBe(false);
  });

  it("send not done and dismissed stays visible", async () => {
    const { result } = render("admin");
    await settled(result);
    act(() => result.current.dismiss());
    expect(result.current.visible).toBe(true);
  });

  it("producer: not visible and loading while capabilities resolve (no registry-default flash)", async () => {
    base({ org_capabilities: { data: [{ capability: "producer_can_manage_casts", enabled: false }], error: null } });
    const { result } = render("producer");
    expect(result.current.isLoading).toBe(true);
    expect(result.current.visible).toBe(false);
    await settled(result);
    expect(result.current.visible).toBe(false);
  });
});
