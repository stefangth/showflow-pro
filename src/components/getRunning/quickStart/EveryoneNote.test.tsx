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

import { EveryoneNote } from "./EveryoneNote";

function org(kind: "staffing" | "production") {
  return { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: kind, org_kind_set_at: null };
}

function renderNote(kind: "staffing" | "production") {
  return renderWithProviders(
    <MemoryRouter>
      <EveryoneNote />
    </MemoryRouter>,
    { authOverrides: { currentOrg: org(kind), roles: ["admin"], hasRole: (r) => r === "admin" } },
  );
}

const EVERYONE = { id: "k1", name: "Everyone", auto_kind: "everyone", auto_sync: true };

describe("EveryoneNote", () => {
  it("renders for a staffing org with an automatic Everyone: localised name, ranking sentence, pill, link", async () => {
    seed({ casts: { data: [EVERYONE], error: null } });
    renderNote("staffing");
    const note = await screen.findByTestId("everyone-note");
    expect(note.textContent).toContain('"Everyone"');
    expect(note.textContent).toContain("It is ranked first in every city");
    expect(screen.getByText("Automatic")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /set up/i })).toHaveAttribute("href", "/settings?tab=casts-coverage");
  });

  it("uses the agency's own name for a renamed Everyone", async () => {
    seed({ casts: { data: [{ ...EVERYONE, name: "Alle Leute" }], error: null } });
    renderNote("staffing");
    expect((await screen.findByTestId("everyone-note")).textContent).toContain('"Alle Leute"');
  });

  it("renders nothing for a staffing org without an automatic Everyone", async () => {
    seed({ casts: { data: [{ id: "k2", name: "Front desk", auto_kind: null, auto_sync: false }], error: null } });
    renderNote("staffing");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("everyone-note")).not.toBeInTheDocument();
  });

  it("renders nothing once Everyone was switched to manual", async () => {
    seed({ casts: { data: [{ ...EVERYONE, auto_sync: false }], error: null } });
    renderNote("staffing");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("everyone-note")).not.toBeInTheDocument();
  });

  it("renders nothing for a production org", async () => {
    seed({ casts: { data: [EVERYONE], error: null } });
    renderNote("production");
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("everyone-note")).not.toBeInTheDocument();
  });
});
