import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { screen, waitFor } from "@testing-library/react";
import i18n from "@/i18n";
import { STORAGE_KEY } from "@/i18n/config";
import { renderWithProviders } from "@/test/renderWithProviders";
import SandboxViewerPage from "./SandboxViewerPage";
import type { SandboxSnapshot } from "@/data/demo";

const fetchSandboxSnapshotMock = vi.fn();
vi.mock("@/data/demo", () => ({
  fetchSandboxSnapshot: (...args: unknown[]) => fetchSandboxSnapshotMock(...args),
}));

const SNAPSHOT: SandboxSnapshot = {
  org: { label: "Aurora Live", volume: "full" },
  generatedAt: "2026-08-17T10:00:00.000Z",
  kpis: { upcomingDates: 12, confirmedBookings: 34, fillRate: 82, hireOrdersIssued: 5 },
  shows: [{ label: "Winter Cabaret" }, { label: "Spring Revue" }],
  dates: [
    {
      id: "d1",
      date: "2026-08-20",
      showLabel: "Winter Cabaret",
      city: "Berlin",
      status: "fully_filled",
      filled: 4,
      needed: 4,
    },
  ],
  bookingsByStatus: { confirmed: 34, soft_booked: 6, suggested: 2 },
  hireOrders: [{ orderNo: "HO-2026-0001", status: "issued", showLabel: "Winter Cabaret", dateOn: "2026-08-20" }],
};

const RAW_SNAPSHOT: SandboxSnapshot = {
  ...SNAPSHOT,
  dates: [
    { id: "d1", date: "2026-08-20", showLabel: "Winter Cabaret", city: "Berlin", status: "partially_filled", filled: 1, needed: 3 },
    { id: "d2", date: "2026-08-21", showLabel: "Winter Cabaret", city: "Berlin", status: "open", filled: 0, needed: 3 },
    { id: "d3", date: "2026-08-22", showLabel: "Winter Cabaret", city: "Berlin", status: "fully_filled", filled: 3, needed: 3 },
  ],
  bookingsByStatus: { confirmed: 3, cancelled: 1, soft_booked: 2 },
  hireOrders: [
    { orderNo: "HO-2026-0001", status: "draft", showLabel: null, dateOn: null },
    { orderNo: "HO-2026-0002", status: "issued", showLabel: "Winter Cabaret", dateOn: "2026-08-20" },
    { orderNo: "HO-2026-0003", status: "countersigned", showLabel: null, dateOn: null },
  ],
};

const renderAt = (token: string) =>
  renderWithProviders(
    <MemoryRouter initialEntries={[`/sandbox/${token}`]}>
      <Routes>
        <Route path="/sandbox/:token" element={<SandboxViewerPage />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(async () => {
  window.localStorage.removeItem(STORAGE_KEY);
  await i18n.changeLanguage("en");
});

beforeEach(() => {
  fetchSandboxSnapshotMock.mockReset();
});

describe("SandboxViewerPage", () => {
  it("renders skeletons while loading", () => {
    fetchSandboxSnapshotMock.mockReturnValue(new Promise(() => {}));
    const { container } = renderAt("tok-loading");
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders the org label, read only banner, KPIs and a date row for a valid snapshot", async () => {
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: true, snapshot: SNAPSHOT });
    renderAt("tok-valid");

    await waitFor(() => expect(screen.getByText("Aurora Live")).toBeInTheDocument());
    expect(screen.getByText(/demo, read only/i)).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("34")).toBeInTheDocument();
    // fillRate is already a 0-100 percentage from the edge; render as-is (not *100).
    expect(screen.getByText("82%")).toBeInTheDocument();
    expect(screen.getAllByText("Winter Cabaret").length).toBeGreaterThan(0);
    expect(screen.getByText("Berlin")).toBeInTheDocument();
    expect(screen.getByText(/read only demo/i)).toBeInTheDocument();
  });

  it("renders an expired message and no KPIs when the link expired", async () => {
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: false, reason: "expired" });
    renderAt("tok-expired");

    await waitFor(() => expect(screen.getByText(/expired/i)).toBeInTheDocument());
    expect(screen.queryByText("12")).not.toBeInTheDocument();
  });

  it("renders a revoked message when the link was revoked", async () => {
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: false, reason: "revoked" });
    renderAt("tok-revoked");

    await waitFor(() => expect(screen.getByText(/no longer available/i)).toBeInTheDocument());
  });

  it("renders a not found message for an unknown token", async () => {
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: false, reason: "not_found" });
    renderAt("tok-missing");

    await waitFor(() => expect(screen.getByText(/not found/i)).toBeInTheDocument());
  });

  it("shows plain labels instead of raw database values", async () => {
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: true, snapshot: RAW_SNAPSHOT });
    const { container } = renderAt("tok-plain");

    await waitFor(() => expect(screen.getByText("Aurora Live")).toBeInTheDocument());
    const text = container.textContent ?? "";
    for (const raw of ["partially_filled", "fully_filled", "soft_booked", "Untitled", "draft", "countersigned"]) {
      expect(text).not.toContain(raw);
    }
    expect(screen.getByText("Partially Filled")).toBeInTheDocument();
    expect(screen.getByText("Fully Filled")).toBeInTheDocument();
    expect(screen.getByText(/Said yes, waiting on you/)).toBeInTheDocument();
    expect(screen.getByText(/Booked: 3/)).toBeInTheDocument();
    expect(screen.getByText("HO-2026-0001")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Countersigned")).toBeInTheDocument();
  });

  it("renders every status label in English under a German browser", async () => {
    // Store the preference first: LanguageProvider resets the runtime to the detected
    // language on mount, so changeLanguage alone would be flipped back to English.
    window.localStorage.setItem(STORAGE_KEY, "de");
    await i18n.changeLanguage("de");
    fetchSandboxSnapshotMock.mockResolvedValue({ ok: true, snapshot: RAW_SNAPSHOT });
    renderAt("tok-de");

    await waitFor(() => expect(screen.getByText("Aurora Live")).toBeInTheDocument());
    expect(screen.getByText("Partially Filled")).toBeInTheDocument();
    expect(screen.getByText("Fully Filled")).toBeInTheDocument();
    expect(screen.getByText("Open")).toBeInTheDocument();
    expect(screen.getByText(/Said yes, waiting on you/)).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.getByText("Awaiting countersign")).toBeInTheDocument();
    expect(screen.getByText("Countersigned")).toBeInTheDocument();
  });
});
