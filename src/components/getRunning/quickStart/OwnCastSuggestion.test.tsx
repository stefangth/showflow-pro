import { describe, it, expect, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase, type TableSeed } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

function seed(s: Record<string, TableSeed>) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, createFakeSupabase(s));
}

import { OwnCastSuggestion } from "./OwnCastSuggestion";

function org(kind: "staffing" | "production") {
  return { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: kind, org_kind_set_at: null };
}

function renderIt(kind: "staffing" | "production") {
  return renderWithProviders(
    <MemoryRouter>
      <OwnCastSuggestion>
        <div>ranking matrix</div>
      </OwnCastSuggestion>
    </MemoryRouter>,
    { authOverrides: { currentOrg: org(kind), roles: ["admin"], hasRole: (r) => r === "admin" } },
  );
}

const EVERYONE = { id: "k1", name: "Everyone", auto_kind: "everyone", auto_sync: true };

describe("OwnCastSuggestion", () => {
  it("leads with the suggestion for a staffing org whose Everyone is automatic, matrix still reachable", async () => {
    seed({ casts: { data: [EVERYONE], error: null } });
    renderIt("staffing");
    expect(await screen.findByText("Set up your own casts")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /set up/i })).toHaveAttribute("href", "/settings?tab=casts-coverage");
    expect(screen.queryByText("ranking matrix")).not.toBeInTheDocument();
    (await screen.findByRole("button", { name: /ranking/i })).click();
    expect(await screen.findByText("ranking matrix")).toBeInTheDocument();
  });

  it("shows only the matrix when Everyone is manual", async () => {
    seed({ casts: { data: [{ ...EVERYONE, auto_sync: false }], error: null } });
    renderIt("staffing");
    expect(await screen.findByText("ranking matrix")).toBeInTheDocument();
    expect(screen.queryByText("Set up your own casts")).not.toBeInTheDocument();
  });

  it("shows only the matrix for a production org", async () => {
    seed({ casts: { data: [], error: null } });
    renderIt("production");
    expect(await screen.findByText("ranking matrix")).toBeInTheDocument();
    expect(screen.queryByText("Set up your own casts")).not.toBeInTheDocument();
  });
});
