import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client, can } = vi.hoisted(() => ({ client: {} as Record<string, unknown>, can: { value: true } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: () => ({ hasRole: () => true, currentOrg: { id: "org-1" } }) }));
vi.mock("@/hooks/useCapabilities", () => ({ useCan: () => can.value }));
vi.mock("@/components/casts/CastDetailsSheet", () => ({ CastDetailsSheet: () => null }));

const casts = [
  { id: "k1", name: "Everyone", org_id: "org-1", auto_kind: "everyone", auto_sync: true },
  { id: "cast-2", name: "Cast B", org_id: "org-1", auto_kind: null, auto_sync: false },
];

function seed(autoSync = true) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(
    client,
    createFakeSupabase({
      cities: { data: [], error: null },
      casts: { data: casts.map((c) => (c.id === "k1" ? { ...c, auto_sync: autoSync } : c)), error: null },
      cast_members: { data: [], error: null },
      cast_city_priority: { data: [], error: null },
      shows: { data: [], error: null },
      show_dates: { data: [], error: null },
      show_cast_eligibility: { data: [], error: null },
    }),
  );
}

import { CoveragePanel } from "./CoveragePanel";

describe("CoveragePanel automatic Everyone team", () => {
  it("shows the Automatic pill beside Everyone only, and the row stays openable", async () => {
    can.value = true;
    seed();
    renderWithProviders(<CoveragePanel orgId="org-1" />);
    expect(await screen.findByText("Automatic")).toBeInTheDocument();
    expect(screen.getAllByText("Automatic")).toHaveLength(1);
  });

  it("offers Stop adding new people automatically, confirms, then calls set_everyone_manual", async () => {
    can.value = true;
    seed();
    renderWithProviders(<CoveragePanel orgId="org-1" />);
    const trigger = await screen.findByRole("button", { name: /options for/i });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Stop adding new people automatically" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(client.calls).not.toContainEqual(expect.objectContaining({ table: "rpc:set_everyone_manual" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop adding automatically" }));
    await waitFor(() => {
      expect(client.calls).toContainEqual({ table: "rpc:set_everyone_manual", method: "rpc", args: [{ p_org: "org-1" }] });
    });
  });

  it("hides the menu from users who cannot manage casts", async () => {
    can.value = false;
    seed();
    renderWithProviders(<CoveragePanel orgId="org-1" />);
    expect(await screen.findByText("Automatic")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /options for/i })).not.toBeInTheDocument();
  });

  it("shows no pill or menu once Everyone is manual", async () => {
    can.value = true;
    seed(false);
    renderWithProviders(<CoveragePanel orgId="org-1" />);
    await screen.findByText("Cast B");
    expect(screen.queryByText("Automatic")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /options for/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Cast B"));
  });
});
