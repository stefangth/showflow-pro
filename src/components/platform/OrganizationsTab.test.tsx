import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));
const switchOrgSpy = vi.fn();
const navigateSpy = vi.fn();
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: () => ({ switchOrg: (...a: unknown[]) => switchOrgSpy(...a) }) }));
vi.mock("react-router-dom", async (orig) => ({
  ...(await orig<typeof import("react-router-dom")>()),
  useNavigate: () => navigateSpy,
}));
// These child components pull in their own data-access modules; stub them out
// so this test only exercises OrganizationsTab's own row rendering + chips.
vi.mock("./NewOrgDialog", () => ({ NewOrgDialog: () => null }));
vi.mock("./EditOrgDialog", () => ({ EditOrgDialog: () => null }));
vi.mock("./OrgInvitePopover", () => ({ OrgInvitePopover: () => null }));
vi.mock("./OrgMembersPopover", () => ({ OrgMembersPopover: () => null }));

const fetchPlatformOrgStatsSpy = vi.fn();
const fetchAllOrgEntitlementsSpy = vi.fn();
vi.mock("@/data/platform", () => ({
  fetchPlatformOrgStats: (...args: unknown[]) => fetchPlatformOrgStatsSpy(...args),
  fetchAllOrgEntitlements: (...args: unknown[]) => fetchAllOrgEntitlementsSpy(...args),
  setOrgStatus: vi.fn().mockResolvedValue(undefined),
}));

import { OrganizationsTab } from "./OrganizationsTab";

const ORG_STAT = (org_id: string, name: string, slug: string) => ({
  org_id, name, slug, status: "active",
  member_count: 1, active_artist_count: 1, bookings_30d: 0, last_activity_at: null,
  is_demo: false, org_kind: "production" as const,
});

const wrap = (ui: React.ReactNode) => renderWithProviders(<MemoryRouter>{ui}</MemoryRouter>);

describe("OrganizationsTab module chips", () => {
  beforeEach(() => {
    fetchPlatformOrgStatsSpy.mockReset();
    fetchAllOrgEntitlementsSpy.mockReset();
  });

  it("renders a chip per enabled feature, grouped by org", async () => {
    fetchPlatformOrgStatsSpy.mockResolvedValue([
      ORG_STAT("o1", "Acme", "acme"),
      ORG_STAT("o2", "Beta", "beta"),
    ]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([
      { org_id: "o1", feature: "booking_flow", enabled: true },
      { org_id: "o1", feature: "hire_orders", enabled: true },
      { org_id: "o2", feature: "hire_orders", enabled: false },
      // o2 has no booking_flow row at all -> falls back to the registry default (enabled).
    ]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeInTheDocument());

    const acmeRow = screen.getByText("Acme").closest("tr")!;
    expect(within(acmeRow).getByText("BF")).toBeInTheDocument();
    expect(within(acmeRow).getByText("HO")).toBeInTheDocument();

    const betaRow = screen.getByText("Beta").closest("tr")!;
    expect(within(betaRow).getByText("BF")).toBeInTheDocument();
    expect(within(betaRow).queryByText("HO")).not.toBeInTheDocument();
  });

  it("sits the table on a card, so the pinned name column has the same surface as the rows", async () => {
    fetchPlatformOrgStatsSpy.mockResolvedValue([ORG_STAT("o1", "Acme", "acme")]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeInTheDocument());
    expect(screen.getByRole("table").closest(".bg-card")).not.toBeNull();
  });

  it("shows the workspace type in a Type column", async () => {
    fetchPlatformOrgStatsSpy.mockResolvedValue([
      { ...ORG_STAT("o1", "Acme", "acme"), org_kind: "production" as const },
      { ...ORG_STAT("o2", "Beta", "beta"), org_kind: "staffing" as const },
    ]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeInTheDocument());

    const acmeRow = screen.getByText("Acme").closest("tr")!;
    expect(within(acmeRow).getByText("Live production")).toBeInTheDocument();

    const betaRow = screen.getByText("Beta").closest("tr")!;
    expect(within(betaRow).getByText("Staffing agency")).toBeInTheDocument();
  });

  it("ignores an unknown feature row instead of crashing the render", async () => {
    fetchPlatformOrgStatsSpy.mockResolvedValue([ORG_STAT("o1", "Acme", "acme")]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([
      { org_id: "o1", feature: "not_a_real_feature", enabled: true },
    ]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Acme")).toBeInTheDocument());
    expect(screen.queryByText("not_a_real_feature")).not.toBeInTheDocument();
  });

  it("Enter shows the chosen org on Today without a reload", async () => {
    const order: string[] = [];
    let finishSwitch: () => void = () => {};
    switchOrgSpy.mockReset();
    navigateSpy.mockReset();
    switchOrgSpy.mockImplementation(() => new Promise<boolean>((res) => {
      order.push("switch:start");
      finishSwitch = () => { order.push("switch:done"); res(true); };
    }));
    navigateSpy.mockImplementation(() => order.push("navigate"));
    fetchPlatformOrgStatsSpy.mockResolvedValue([ORG_STAT("o1", "Acme", "acme"), ORG_STAT("o2", "Beta", "beta")]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Beta")).toBeInTheDocument());

    const betaRow = screen.getByText("Beta").closest("tr")!;
    fireEvent.click(within(betaRow).getByRole("button", { name: /enter/i }));

    await waitFor(() => expect(switchOrgSpy).toHaveBeenCalledWith("o2"));
    expect(navigateSpy).not.toHaveBeenCalled();
    finishSwitch();
    await waitFor(() => expect(navigateSpy).toHaveBeenCalled());
    expect(order).toEqual(["switch:start", "switch:done", "navigate"]);
  });

  it("Enter shows an error and stays put when the org cannot be opened", async () => {
    switchOrgSpy.mockReset();
    navigateSpy.mockReset();
    toastError.mockReset();
    switchOrgSpy.mockResolvedValue(false);
    fetchPlatformOrgStatsSpy.mockResolvedValue([ORG_STAT("o2", "Beta", "beta")]);
    fetchAllOrgEntitlementsSpy.mockResolvedValue([]);
    wrap(<OrganizationsTab />);
    await waitFor(() => expect(screen.getByText("Beta")).toBeInTheDocument());

    fireEvent.click(within(screen.getByText("Beta").closest("tr")!).getByRole("button", { name: /enter/i }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});
