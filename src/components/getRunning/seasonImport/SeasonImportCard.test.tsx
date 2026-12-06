import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase, type TableSeed } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

function seed(s: Record<string, TableSeed>) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, createFakeSupabase(s));
}
const calls = () => (client as unknown as ReturnType<typeof createFakeSupabase>).calls;

import { SeasonImportCard } from "./SeasonImportCard";

const ORG = {
  id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false,
  org_kind: "production" as const, org_kind_set_at: null, sample_kind: null,
};

function renderCard(role: "admin" | "producer" = "admin") {
  return renderWithProviders(
    <MemoryRouter>
      <SeasonImportCard />
    </MemoryRouter>,
    { authOverrides: { currentOrg: ORG, roles: [role], hasRole: (r) => r === role } },
  );
}

beforeEach(() => {
  localStorage.clear();
  seed({
    org_entitlements: { data: [{ feature: "booking_flow", enabled: true }], error: null },
    org_capabilities: { data: [], error: null },
    org_capability_policies: { data: [], error: null },
    show_dates: { data: null, error: null, count: 0 },
  });
});

describe("SeasonImportCard", () => {
  it("offers a sheet, Airtable, or setting it up by hand", async () => {
    renderCard();
    expect(await screen.findByText("Bring your season in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use a sheet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Airtable" })).toBeInTheDocument();
  });

  it("closes when the viewer sets it up by hand", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "No sheet? Set it up by hand" }));
    await waitFor(() => expect(screen.queryByTestId("season-import-card")).not.toBeInTheDocument());
  });

  it("saves the sheet source and shows the connect step", async () => {
    renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Use a sheet" }));
    await screen.findByTestId("step-body-connect");
    const upsert = calls().find((c) => c.table === "app_settings" && c.method === "upsert");
    expect(JSON.stringify(upsert?.args[0])).toContain("sheet");
  });

  it("hides the Airtable option from a producer without trigger_sync", async () => {
    seed({
      org_entitlements: { data: [{ feature: "booking_flow", enabled: true }], error: null },
      org_capabilities: { data: [{ capability: "producer_can_configure_airtable", enabled: true }], error: null },
      org_capability_policies: { data: [], error: null },
      show_dates: { data: null, error: null, count: 0 },
    });
    renderCard("producer");
    expect(await screen.findByRole("button", { name: "Use a sheet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect Airtable" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "No sheet? Set it up by hand" })).toBeInTheDocument();
  });
});
