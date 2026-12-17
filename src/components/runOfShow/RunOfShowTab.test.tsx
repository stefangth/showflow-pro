import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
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
vi.mock("@/hooks/useRunOfShowFollow", () => ({ useRunOfShowFollow: vi.fn() }));
vi.mock("@/hooks/useRunOfShowLive", () => ({ useServerNow: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useRunOfShow, useRunOfShowArtistNames, useBookedArtistsForDate } from "@/hooks/useRunOfShow";
import { useRunOfShowRealtime } from "@/hooks/useRunOfShowRealtime";
import { useRunOfShowFollow } from "@/hooks/useRunOfShowFollow";
import { useServerNow } from "@/hooks/useRunOfShowLive";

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

/** 20:02:00 in Berlin on the show day. */
const NOW = Date.parse("2026-12-15T19:02:00Z");
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

function liveState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: "s1",
    state: "live",
    currentRowId: "r3",
    currentStartedAt: ago(136),
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: ago(1100),
    // 60 planned minutes from here end 80 s before the projected end: 1:20 behind.
    plannedStartAt: new Date(NOW + 614_000).toISOString(),
    endedAt: null,
    callerUserId: null,
    stepSeq: 0,
    keepTimes: false,
    runId: null,
    session: 1,
    updatedAt: ago(136),
    lastActivityAt: ago(136),
    callerName: null,
    ...over,
  };
}

function setFollow(live: RunOfShowLiveState | null) {
  vi.mocked(useRunOfShowFollow).mockReturnValue({ live, offsetMs: 0, isError: false, reconnecting: false, updatedAt: null, tracking: false });
}

describe("RunOfShowTab", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    setRole("admin");
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
    vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
    setFollow(null);
    vi.mocked(useServerNow).mockReturnValue(NOW);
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

  describe("follow view", () => {
    const LIVE_SHEET = {
      id: "s1",
      columns: [{ key: "notes", label: "Notes", width: 160, visible: true }],
    };
    const LIVE_ROWS = [
      row({ id: "r1", title: "Welcome", duration_seconds: 600 }),
      row({ id: "r2", title: "The mirror scene", duration_seconds: 405, cells: { notes: "Mirror flown in" } }),
      row({ id: "r3", title: "Aerial duet", duration_seconds: 270, cells: { notes: "Rig check done" } }),
      row({ id: "r4", title: "Act one main block", duration_seconds: 2700 }),
      row({ id: "r5", title: "Interval", duration_seconds: 1200 }),
      row({ id: "r6", title: "Finale and bows", duration_seconds: 260, artistIds: ["me"] }),
    ];

    function renderLive(opts: { canEdit?: boolean; artist?: boolean; live?: RunOfShowLiveState | null } = {}) {
      if (opts.artist) {
        setRole("artist");
        vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [{ artist_id: "me", name: "Lena" }] } as never);
      }
      setData({ sheet: LIVE_SHEET, rows: LIVE_ROWS });
      setFollow(opts.live === undefined ? liveState() : opts.live);
      return renderWithProviders(
        <MemoryRouter>
          <RunOfShowTab showDate={DATE} canEdit={opts.canEdit ?? false} myArtistId={opts.artist ? "me" : null} />
        </MemoryRouter>,
      );
    }

    const band = () => screen.queryByRole("region", { name: "Live" });

    it("live, booked artist: a band with title, time left, pace and the two actions", () => {
      renderLive({ artist: true });
      const b = band()!;
      expect(b).toBeInTheDocument();
      expect(within(b).getByText("Aerial duet", { selector: "[aria-live]" })).toBeInTheDocument();
      expect(b).toHaveTextContent("2:14 left");
      expect(b).toHaveTextContent("1:20 behind");
      expect(within(b).getByRole("button", { name: "Open timer" })).toBeInTheDocument();
      expect(within(b).getByRole("link", { name: "Open full view" })).toHaveAttribute("href", "/run-of-show/sd-1");
      expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    });

    it("shows the four row window in all visible columns, current row highlighted", () => {
      renderLive({ artist: true });
      const table = within(band()!).getByRole("table");
      const titles = within(table)
        .getAllByRole("row")
        .slice(1)
        .map((r) => r.textContent);
      expect(titles).toHaveLength(4);
      expect(titles[0]).toContain("The mirror scene");
      expect(titles[1]).toContain("Aerial duet");
      expect(titles[2]).toContain("Act one main block");
      expect(titles[3]).toContain("Interval");
      expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toContain("Notes");
      // The tab window shows no header row; it stays for screen readers.
      expect(table.querySelector("thead")).toHaveClass("sr-only");
      expect(within(table).getByText("Mirror flown in")).toBeInTheDocument();
      const current = table.querySelector('[data-live="current"]')!;
      expect(current).toHaveTextContent("Aerial duet");
      expect(current.className).toMatch(/bg-accent-tint/);
      // Highlight: the planned length, no countdown and no fill.
      expect(current).toHaveTextContent("4:30");
      expect(current.querySelector("[data-follow-fill]")).toBeNull();
      expect(table.querySelector('[data-live="done"]')).toHaveTextContent("The mirror scene");
    });

    it("tells the artist their next moment at its projected start in the venue zone", () => {
      renderLive({ artist: true });
      // now 20:02:00 + 2:14 left + 45:00 + 20:00 = 21:09:14 Berlin.
      expect(band()!).toHaveTextContent("Your next moment: Finale and bows at about 21:09");
    });

    it("shows no next moment to staff", () => {
      renderLive({ canEdit: true });
      expect(screen.queryByText(/Your next moment/)).not.toBeInTheDocument();
    });

    it("staff follow over realtime, artists over the follow read", () => {
      const { unmount } = renderLive({ canEdit: true });
      expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: true, enabled: true });
      unmount();
      renderLive({ artist: true });
      expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: false, enabled: true });
    });

    it("hides the bottom open button while the band shows", () => {
      const { unmount } = renderLive();
      expect(screen.getAllByRole("link", { name: "Open full view" })).toHaveLength(1);
      unmount();
      renderLive({ canEdit: true });
      expect(screen.queryByRole("link", { name: "Open editor" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("link", { name: "Open full view" })).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    });

    it("Open timer opens the timer page in its own named window", () => {
      const open = vi.spyOn(window, "open").mockReturnValue(null);
      renderLive();
      fireEvent.click(screen.getByRole("button", { name: "Open timer" }));
      expect(open).toHaveBeenCalledWith("/run-of-show/sd-1/timer", "run-of-show-timer-s1", "noopener");
      open.mockRestore();
    });

    it("paused shows the paused pill in the band", () => {
      renderLive({ live: liveState({ state: "paused", pausedAt: ago(10) }) });
      expect(band()!).toHaveTextContent("Paused at Aerial duet");
    });

    it("ended shows the ended pill over the normal tab", () => {
      renderLive({ live: liveState({ state: "ended", currentRowId: null, currentStartedAt: null, endedAt: ago(60) }) });
      expect(band()).not.toBeInTheDocument();
      expect(screen.getByText(/^Ended/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open full view" })).toBeInTheDocument();
      expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).not.toContain("Notes");
    });

    it("not live: exactly today's tab", () => {
      renderLive({ artist: true, live: liveState({ state: "idle", currentRowId: null, currentStartedAt: null }) });
      expect(band()).not.toBeInTheDocument();
      expect(screen.queryByText("Live")).not.toBeInTheDocument();
      expect(screen.queryByText(/Your next moment/)).not.toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Your moments" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open full view" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Open timer" })).not.toBeInTheDocument();
    });
  });
});
