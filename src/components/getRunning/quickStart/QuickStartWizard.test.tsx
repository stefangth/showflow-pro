import { describe, it, expect, vi } from "vitest";
import { fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { QuickStartModel } from "@/lib/getRunning/quickStart";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
Object.assign(client, createFakeSupabase({}));

// The step body has its own suite (ProductionsStep.test.tsx). Here only what the quick
// start hands it: no "Add a date" in the client step, and a refresh when the catalog changes.
const productionsProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }));
vi.mock("@/components/getRunning/v3/steps/ProductionsStep", () => ({
  ProductionsStep: (props: { onCatalogChanged?: () => void; showAddDate?: boolean; continueEnabled?: boolean }) => {
    productionsProps.last = props;
    return (
      <button type="button" onClick={() => props.onCatalogChanged?.()}>
        stub save production
      </button>
    );
  },
}));

import { QuickStartWizard } from "./QuickStartWizard";

const ORG = { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: "staffing" as const, org_kind_set_at: null };
const MODEL: QuickStartModel = {
  steps: [
    { key: "first_catalog", done: false },
    { key: "first_date", done: false },
    { key: "parts", done: false },
    { key: "people", done: false },
    { key: "send", done: false },
  ],
  targetDate: null,
  nextStep: "first_catalog",
  firstAskSent: false,
};

describe("QuickStartWizard first_catalog step", () => {
  it("enables Continue from the model once the step is done", async () => {
    renderWithProviders(
      <MemoryRouter>
        <QuickStartWizard
          model={{ ...MODEL, steps: MODEL.steps.map((s) => (s.key === "first_catalog" ? { ...s, done: true } : s)) }}
          initialKey="first_catalog"
          onClose={vi.fn()}
        />
      </MemoryRouter>,
      { authOverrides: { currentOrg: ORG, roles: ["admin"], hasRole: (r) => r === "admin" } },
    );
    await screen.findByRole("button", { name: "stub save production" });
    expect(productionsProps.last?.continueEnabled).toBe(true);
  });

  it("re-reads the quick start model when a production is saved, and hides Add a date", async () => {
    const { queryClient } = renderWithProviders(
      <MemoryRouter>
        <QuickStartWizard model={MODEL} initialKey="first_catalog" onClose={vi.fn()} />
      </MemoryRouter>,
      { authOverrides: { currentOrg: ORG, roles: ["admin"], hasRole: (r) => r === "admin" } },
    );
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    fireEvent.click(await screen.findByRole("button", { name: "stub save production" }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ["quick-start"] }));
    expect(productionsProps.last?.showAddDate).toBe(false);
    // Continue follows the quick start's own rule for this step (one production), not the board's.
    expect(productionsProps.last?.continueEnabled).toBe(false);
  });
});
