import { describe, it, expect, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
Object.assign(client, createFakeSupabase({}));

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

describe("EveryoneNote", () => {
  it("renders for a staffing org with the localised Everyone name and the ranking sentence", () => {
    renderNote("staffing");
    const note = screen.getByTestId("everyone-note");
    expect(note.textContent).toContain('"Everyone"');
    expect(note.textContent).toContain("It is ranked first in every city");
    expect(screen.getByText("Automatic")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /set up/i })).toHaveAttribute("href", "/settings?tab=casts-coverage");
  });

  it("renders nothing for a production org", () => {
    renderNote("production");
    expect(screen.queryByTestId("everyone-note")).not.toBeInTheDocument();
  });
});
