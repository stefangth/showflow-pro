import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { RunOfShowTab } from "./RunOfShowTab";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShow: vi.fn(),
  useRunOfShowArtistNames: vi.fn(),
  useBookedArtistsForDate: vi.fn(),
}));
vi.mock("@/hooks/useRunOfShowRealtime", () => ({ useRunOfShowRealtime: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useRunOfShow, useRunOfShowArtistNames, useBookedArtistsForDate } from "@/hooks/useRunOfShow";
import { useRunOfShowRealtime } from "@/hooks/useRunOfShowRealtime";

const DATE = { id: "sd-1", date: "2026-12-15", session_1: "20:00:00", session_2: null, session_3: null, duration_minutes: 60 };

const sheet = { id: "s1", columns: [] };
const row = (over: Record<string, unknown>) => ({
  id: "r", kind: "item", title: "Row", duration_seconds: 300, cells: {}, artistIds: [], position: 0, ...over,
});

function setRole(role: "admin" | "artist") {
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role } as never);
}
function setData(data: unknown, extra: Record<string, unknown> = {}) {
  vi.mocked(useRunOfShow).mockReturnValue({ data, isLoading: false, isError: false, ...extra } as never);
}
function renderTab(canEdit: boolean) {
  return renderWithProviders(
    <MemoryRouter>
      <RunOfShowTab showDate={DATE} canEdit={canEdit} />
    </MemoryRouter>,
  );
}

describe("RunOfShowTab", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setRole("admin");
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
    vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  });

  it("renders rows with clock times from session 1", () => {
    setData({
      sheet,
      rows: [row({ id: "r1", title: "Opening", duration_seconds: 300 }), row({ id: "r2", title: "Act one" })],
    });
    renderTab(true);
    expect(screen.getByText("Opening")).toBeInTheDocument();
    expect(screen.getAllByText("20:00").length).toBe(2); // first row and the session caption
    expect(screen.getAllByText("20:05").length).toBeGreaterThan(0);
    expect(screen.getByText(/Total/)).toBeInTheDocument();
  });

  it("date tab compact keeps built-in order and labels", () => {
    setData({
      sheet: {
        id: "s1",
        columns: [{ key: "notes", label: "Notes", width: 160, visible: true }],
        builtin_columns: { title: { label: "Act" }, duration: { visible: false } },
        column_order: ["notes", "title", "time", "duration", "artists"],
      },
      rows: [row({ id: "r1", title: "Opening", cells: { notes: "Haze on" } })],
    });
    renderTab(true);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Act", "Time", "Artists"]);
    expect(screen.queryByText("Haze on")).not.toBeInTheDocument();
  });

  it("enables realtime for the sheet", () => {
    setData({ sheet, rows: [row({})] });
    renderTab(true);
    expect(useRunOfShowRealtime).toHaveBeenCalledWith("s1", true);
  });

  it("shows the empty state when there is no sheet", () => {
    setData(null);
    renderTab(false);
    expect(screen.getByText("Nothing is planned for this date yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("offers Open editor from the empty state for an editor", () => {
    setData(null);
    renderTab(true);
    expect(screen.getByRole("button", { name: "Open editor" })).toBeInTheDocument();
  });

  it("flags a linked artist whose booking was cancelled", () => {
    setData({ sheet, rows: [row({ id: "r1", artistIds: ["a1", "a2"] })] });
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({
      data: [{ artist_id: "a1", name: "Ada Lovelace" }, { artist_id: "a2", name: "Bo Peep" }],
    } as never);
    vi.mocked(useBookedArtistsForDate).mockReturnValue({
      data: [{ artistId: "a1", name: "Ada Lovelace", status: "confirmed" }],
    } as never);
    renderTab(true);
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("Bo Peep")).toBeInTheDocument();
    expect(screen.getAllByText("Not booked on this date")).toHaveLength(1);
  });

  it("does not look up bookings for an artist and never flags anyone", () => {
    setRole("artist");
    setData({ sheet, rows: [row({ artistIds: ["a2"] })] });
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [{ artist_id: "a2", name: "Bo Peep" }] } as never);
    renderTab(false);
    expect(useBookedArtistsForDate).toHaveBeenCalledWith(null);
    expect(screen.queryByText("Not booked on this date")).not.toBeInTheDocument();
  });

  it("links to the editor for an editor and to the full view for a reader", () => {
    setData({ sheet, rows: [row({})] });
    const { unmount } = renderTab(true);
    expect(screen.getByRole("link", { name: "Open editor" })).toHaveAttribute("href", "/run-of-show/sd-1");
    unmount();
    renderTab(false);
    expect(screen.getByRole("link", { name: "Open full view" })).toHaveAttribute("href", "/run-of-show/sd-1");
  });

  it("shows Share to an editor with a sheet only", () => {
    setData({ sheet, rows: [row({})] });
    const { unmount } = renderTab(true);
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    unmount();
    renderTab(false);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("shows Export to an editor with rows only", () => {
    setData({ sheet, rows: [row({})] });
    const { unmount } = renderTab(true);
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    unmount();
    renderTab(false);
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  it("shows no Share without a sheet", () => {
    setData(null);
    renderTab(true);
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("shows a skeleton while loading and an alert on error", () => {
    setData(undefined, { isLoading: true });
    const { unmount } = renderTab(true);
    expect(screen.getByTestId("run-of-show-loading")).toBeInTheDocument();
    unmount();
    setData(undefined, { isError: true });
    renderTab(true);
    expect(screen.getByRole("alert")).toHaveTextContent("The running order could not be loaded.");
  });

  it("lists the viewing artist's own moments first", () => {
    setRole("artist");
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [{ artist_id: "me", name: "Lena" }] } as never);
    setData({
      sheet,
      rows: [
        row({ id: "r1", title: "Welcome", duration_seconds: 600 }),
        row({ id: "r2", title: "Opening", duration_seconds: 300, artistIds: ["me"] }),
        row({ id: "r3", kind: "section", title: "Act two", duration_seconds: null, artistIds: ["me"] }),
      ],
    });
    renderWithProviders(
      <MemoryRouter>
        <RunOfShowTab showDate={DATE} canEdit={false} myArtistId="me" />
      </MemoryRouter>,
    );
    const mine = screen.getByRole("region", { name: "Your moments" });
    expect(mine.textContent).toBe("Your moments20:10Opening");
  });

  it("shows no moments block for staff or an artist on no row", () => {
    setData({ sheet, rows: [row({ id: "r1", artistIds: ["someone"] })] });
    renderWithProviders(
      <MemoryRouter>
        <RunOfShowTab showDate={DATE} canEdit={false} myArtistId="me" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("region", { name: "Your moments" })).not.toBeInTheDocument();
  });

  it("counts the artist's moments from the start when there is no session time", () => {
    setRole("artist");
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
    setData({ sheet, rows: [row({ id: "r1", duration_seconds: 720 }), row({ id: "r2", title: "Duet", artistIds: ["me"] })] });
    renderWithProviders(
      <MemoryRouter>
        <RunOfShowTab showDate={{ ...DATE, session_1: null }} canEdit={false} myArtistId="me" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("region", { name: "Your moments" }).textContent).toBe("Your moments+12 minDuet");
  });
});
