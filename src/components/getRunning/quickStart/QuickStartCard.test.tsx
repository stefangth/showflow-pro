import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders, screen } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { composeQuickStart, type QuickStartInput, type QuickStartModel } from "@/lib/getRunning/quickStart";
import type { OrgKind } from "@/lib/orgKind";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
Object.assign(client, createFakeSupabase({}));

// The card's own visibility rules live in useQuickStart and have their own suite
// (useQuickStart.test.tsx); here the hook hands back an exact model built by the REAL composer.
vi.mock("@/hooks/useQuickStart", async (orig) => ({
  ...(await orig<typeof import("@/hooks/useQuickStart")>()),
  useQuickStart: vi.fn(),
}));

import { useQuickStart } from "@/hooks/useQuickStart";
import { QuickStartCard } from "./QuickStartCard";

const TODAY = "2026-12-02";

function model(kind: OrgKind, over: Partial<QuickStartInput> = {}): QuickStartModel {
  return composeQuickStart(
    {
      kind,
      activeShowIds: ["s1"],
      dates: [{ id: "d1", showId: "s1", date: "2026-12-12", cityId: "c1", session1: "19:30", status: "scheduled" }],
      showMainSlots: { s1: null },
      activeArtistCount: 0,
      tier1StaffedCityIds: [],
      anyAskSent: false,
      ...over,
    },
    TODAY,
  );
}

const dismiss = vi.fn();
function mockHook(m: QuickStartModel | null, visible = true) {
  vi.mocked(useQuickStart).mockReturnValue({ model: m, visible, isLoading: false, dismiss });
}

function renderCard(kind: OrgKind) {
  return renderWithProviders(
    <MemoryRouter>
      <QuickStartCard />
    </MemoryRouter>,
    {
      authOverrides: {
        currentOrg: { id: "org-1", name: "Org", slug: "org", status: "active", is_demo: false, org_kind: kind, org_kind_set_at: null },
        roles: ["admin"],
        hasRole: (r) => r === "admin",
      },
    },
  );
}

beforeEach(() => dismiss.mockClear());

describe("QuickStartCard", () => {
  it("renders nothing when the hook says it is not visible", () => {
    mockHook(model("staffing"), false);
    renderCard("staffing");
    expect(screen.queryByTestId("quick-start-card")).not.toBeInTheDocument();
  });

  it("counts 5 steps for staffing and 6 for production", () => {
    mockHook(model("staffing"));
    const { unmount } = renderCard("staffing");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Send your first ask in 5 steps");
    unmount();
    mockHook(model("production"));
    renderCard("production");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Send your first ask in 6 steps");
  });

  it("shows one chip per step with its state", () => {
    const m = model("staffing");
    mockHook(m);
    renderCard("staffing");
    const chips = screen.getAllByTestId("quick-start-chip");
    expect(chips.map((c) => c.getAttribute("data-key"))).toEqual(m.steps.map((s) => s.key));
    expect(chips.map((c) => c.getAttribute("data-state"))).toEqual(["done", "done", "current", "todo", "todo"]);
  });

  it("opens the wizard at the next step from Continue", () => {
    mockHook(model("staffing"));
    renderCard("staffing");
    fireEvent.click(screen.getByRole("button", { name: /^continue:/i }));
    expect(screen.getByTestId("wizard-shell")).toBeInTheDocument();
    expect(screen.getByRole("button", { current: "step" })).toHaveTextContent(/per/i);
    expect(screen.getByRole("heading", { name: /how many .* does it need/i })).toBeInTheDocument();
  });

  it("after the first ask: says so, links to Today and closes via dismiss", () => {
    mockHook(model("staffing", { showMainSlots: { s1: 2 }, activeArtistCount: 3, anyAskSent: true }));
    renderCard("staffing");
    expect(screen.getByText("First ask sent. See answers on Today.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Today" })).toHaveAttribute("href", "/today");
    fireEvent.click(screen.getByRole("button", { name: "Close the quick start" }));
    expect(dismiss).toHaveBeenCalled();
  });
});
