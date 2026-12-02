import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase, type TableSeed } from "@/test/supabaseFake";
import type { QuickStartDate } from "@/lib/getRunning/quickStart";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

function seed(s: Record<string, TableSeed>) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(client, createFakeSupabase(s));
}
function calls() {
  return (client as unknown as ReturnType<typeof createFakeSupabase>).calls;
}

import { MainCastStep } from "./MainCastStep";

const ORG = { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "production" as const, org_kind_set_at: null };
const TARGET: QuickStartDate = { id: "d1", showId: "s1", date: "2026-12-12", cityId: "c1", session1: "19:30", status: "scheduled" };

function renderStep(props: { done: boolean; onDone?: () => void }) {
  const onDone = props.onDone ?? vi.fn();
  renderWithProviders(
    <MemoryRouter>
      <MainCastStep orgId="org-1" done={props.done} target={TARGET} onDone={onDone} />
    </MemoryRouter>,
    { authOverrides: { currentOrg: ORG, roles: ["admin"], hasRole: (r) => r === "admin" } },
  );
  return { onDone };
}

beforeEach(() => {
  seed({
    artists: { data: [{ id: "a1", name: "Ines Vermeer" }, { id: "a2", name: "Jonas Brandt" }, { id: "a3", name: "Sam Ortiz" }], error: null },
    artist_skills: { data: [], error: null },
    "rpc:create_main_cast": { data: "cast-new", error: null },
  });
});

describe("MainCastStep", () => {
  it("pre-fills the name from the vocabulary", async () => {
    renderStep({ done: false });
    expect(await screen.findByLabelText("Name")).toHaveValue("Main cast");
  });

  it("keeps Continue disabled until a member is ticked", async () => {
    renderStep({ done: false });
    await screen.findByText("Ines Vermeer");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Ines Vermeer" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("creates the main cast with the ticked artists", async () => {
    const { onDone } = renderStep({ done: false });
    await screen.findByText("Ines Vermeer");
    fireEvent.click(screen.getByRole("checkbox", { name: "Ines Vermeer" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Sam Ortiz" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const rpc = calls().find((c) => c.table === "rpc:create_main_cast");
    expect(rpc?.args[0]).toEqual({ p_org: "org-1", p_name: "Main cast", p_artist_ids: ["a1", "a3"] });
  });

  it("points at the unstaffed first cast instead of creating another one", async () => {
    seed({
      artists: { data: [{ id: "a1", name: "Ines Vermeer" }], error: null },
      cast_city_priority: {
        data: [{ cast_id: "cast-1", cast: { id: "cast-1", name: "Ensemble A" }, city: { name: "Hamburg" } }],
        error: null,
      },
    });
    renderStep({ done: false });
    expect(
      await screen.findByText("Ensemble A is asked first in Hamburg but has nobody active yet."),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the ranking" })).toHaveAttribute(
      "href",
      "/settings?tab=casts-coverage",
    );
    const read = calls().find((c) => c.table === "cast_city_priority");
    expect(read).toBeDefined();
  });

  it("shows the cast already ranked first when the step is done", async () => {
    seed({
      show_cast_eligibility: { data: [], error: null },
      cast_city_priority: { data: [{ cast_id: "cast-1", priority: 1 }], error: null },
      casts: { data: [{ id: "cast-1", name: "Ensemble A" }], error: null },
    });
    renderStep({ done: true });
    expect(await screen.findByText("Already set: Ensemble A")).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  });
});
