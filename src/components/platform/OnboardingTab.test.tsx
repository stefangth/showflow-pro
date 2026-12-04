import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { MilestoneRow, StepKey } from "@/lib/platform/onboardingFunnel";
import { ONBOARDING_STEPS } from "@/lib/platform/onboardingFunnel";
import { TONES } from "@/components/ui/tones";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn() } }));
vi.mock("./EditOrgDialog", () => ({
  EditOrgDialog: ({ org }: { org: { name: string } | null }) => (org ? <div role="dialog">{`editing ${org.name}`}</div> : null),
}));

const fetchOnboardingMilestonesSpy = vi.fn();
const fetchPlatformOrgStatsSpy = vi.fn();
vi.mock("@/data/platform", () => ({
  fetchOnboardingMilestones: (...a: unknown[]) => fetchOnboardingMilestonesSpy(...a),
  fetchPlatformOrgStats: (...a: unknown[]) => fetchPlatformOrgStatsSpy(...a),
}));

import { OnboardingTab } from "./OnboardingTab";

const NOW = new Date("2026-12-02T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function row(id: string, name: string, kind: MilestoneRow["org_kind"], reached: Partial<Record<StepKey, string>>): MilestoneRow {
  const at = Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, null])) as Record<StepKey, string | null>;
  return { org_id: id, name, org_kind: kind, booking_flow_enabled: true, contracts_enabled: true, sample_opened_at: null, at: { ...at, ...reached } };
}

const allReached = Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, daysAgo(40)])) as Record<StepKey, string>;
const stuckStaffing = row("s1", "Messe Personal Nord", "staffing", {
  org_created: daysAgo(50), admin_in: daysAgo(49), first_catalog: daysAgo(48), first_date: daysAgo(23),
});
const stuckProduction = row("p1", "Theater am Fluss", "production", { org_created: daysAgo(9) });
const finished = row("p2", "Bühnenwerk", "production", allReached);

function stat(r: MilestoneRow) {
  return { org_id: r.org_id, name: r.name, slug: r.org_id, status: "active", member_count: 1, active_artist_count: 0,
    bookings_30d: 0, last_activity_at: null, is_demo: false, org_kind: r.org_kind };
}

function seed(rows: MilestoneRow[]) {
  fetchOnboardingMilestonesSpy.mockResolvedValue(rows);
  fetchPlatformOrgStatsSpy.mockResolvedValue(rows.map(stat));
}

describe("OnboardingTab", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    vi.setSystemTime(NOW);
    fetchOnboardingMilestonesSpy.mockReset();
    fetchPlatformOrgStatsSpy.mockReset();
    toastError.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("shows one funnel per kind that has orgs, with captions in that kind's words", async () => {
    seed([stuckStaffing, stuckProduction, finished]);
    renderWithProviders(<OnboardingTab />);
    const prod = await screen.findByRole("region", { name: "Live production" });
    const staff = screen.getByRole("region", { name: "Staffing agency" });
    expect(within(prod).getByText("2 orgs")).toBeInTheDocument();
    expect(within(prod).getByText("First production")).toBeInTheDocument();
    expect(within(staff).getByText("First client")).toBeInTheDocument();
    expect(within(staff).getByText("First shift")).toBeInTheDocument();
  });

  it("says when a step is not in use and names a smaller denominator", async () => {
    const noContracts = { ...stuckStaffing, contracts_enabled: false };
    const prodNoContracts = { ...stuckProduction, contracts_enabled: false };
    seed([noContracts, prodNoContracts, finished]);
    renderWithProviders(<OnboardingTab />);
    const staff = await screen.findByRole("region", { name: "Staffing agency" });
    const staffContract = within(staff).getByRole("group", { name: "First work order" });
    expect(staffContract).toHaveTextContent("Not in use");
    expect(staffContract).not.toHaveTextContent("%");
    const prod = screen.getByRole("region", { name: "Live production" });
    expect(within(prod).getByRole("group", { name: "First contract" })).toHaveTextContent("of 1");
    expect(within(prod).getByRole("group", { name: "First date" })).not.toHaveTextContent("of");
  });

  it("explains the First yes caption on focus", async () => {
    seed([stuckProduction]);
    renderWithProviders(<OnboardingTab />);
    const prod = await screen.findByRole("region", { name: "Live production" });
    fireEvent.focus(within(prod).getByText("First yes"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("An offer was accepted or a booking was confirmed, whoever did it.");
  });

  it("leaves out a kind with no orgs", async () => {
    seed([stuckProduction]);
    renderWithProviders(<OnboardingTab />);
    await screen.findByRole("region", { name: "Live production" });
    expect(screen.queryByRole("region", { name: "Staffing agency" })).toBeNull();
  });

  it("lists orgs stuck longest first with their step and days, finished last", async () => {
    seed([finished, stuckProduction, stuckStaffing]);
    renderWithProviders(<OnboardingTab />);
    await screen.findByText("Messe Personal Nord");
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "Messe Personal Nord", "Theater am Fluss", "Bühnenwerk",
    ]);
    expect(within(rows[0]).getByText("First people added")).toBeInTheDocument();
    expect(within(rows[0]).getByText("23 days")).toBeInTheDocument();
    expect(within(rows[2]).getByText("All steps done")).toBeInTheDocument();
  });

  it("explains the current dot in a tooltip", async () => {
    seed([stuckStaffing]);
    renderWithProviders(<OnboardingTab />);
    const dot = await screen.findByRole("button", { name: "First people added, waiting 23 days" });
    fireEvent.focus(dot);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("First people added · waiting 23 days");
  });

  it("opens the org dialog from the org name button, which is the row's only tab stop", async () => {
    seed([stuckProduction]);
    renderWithProviders(<OnboardingTab />);
    const name = await screen.findByRole("button", { name: "Theater am Fluss" });
    expect(name.tagName).toBe("BUTTON");
    expect(screen.getAllByRole("row")[1]).not.toHaveAttribute("tabindex");
    for (const dot of screen.getAllByRole("button", { name: /, / })) expect(dot).toHaveAttribute("tabindex", "-1");
    fireEvent.click(name);
    expect(await screen.findByRole("dialog")).toHaveTextContent("editing Theater am Fluss");
  });

  it("still opens the dialog when the row itself is clicked", async () => {
    seed([stuckProduction]);
    renderWithProviders(<OnboardingTab />);
    fireEvent.click((await screen.findAllByRole("cell"))[1]);
    expect(await screen.findByRole("dialog")).toHaveTextContent("editing Theater am Fluss");
  });

  it("does not open the dialog from Enter or a click on a dot", async () => {
    seed([stuckProduction]);
    renderWithProviders(<OnboardingTab />);
    const dot = await screen.findByRole("button", { name: /^Admin signed in, waiting/ });
    fireEvent.keyDown(dot, { key: "Enter" });
    fireEvent.click(dot);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so instead of doing nothing when org details are not loaded yet", async () => {
    fetchOnboardingMilestonesSpy.mockResolvedValue([stuckProduction]);
    fetchPlatformOrgStatsSpy.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<OnboardingTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Theater am Fluss" }));
    expect(toastError).toHaveBeenCalledWith("Org details are still loading. Try again in a moment.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("colours the current dot like the For pill once it is red", async () => {
    seed([stuckStaffing]);
    renderWithProviders(<OnboardingTab />);
    const dot = await screen.findByRole("button", { name: "First people added, waiting 23 days" });
    expect(dot.className).toContain(TONES.risk.dot);
  });

  it("shows the error message when the milestones cannot load", async () => {
    fetchOnboardingMilestonesSpy.mockRejectedValue(new Error("Forbidden: platform admin only"));
    fetchPlatformOrgStatsSpy.mockResolvedValue([]);
    renderWithProviders(<OnboardingTab />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Forbidden: platform admin only");
  });
});
