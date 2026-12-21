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
    expect(screen.getAllByText("20:00").length).toBe(3); // the range, the first row and the session caption
    expect(screen.getAllByText("20:05").length).toBeGreaterThan(0);
  });

  it("leads with the planned range, the total, the plan pill and the actions above the table", () => {
    setData({ sheet, rows: [row({ id: "r1", title: "Opening", duration_seconds: 3600 })] });
    renderTab(true);
    expect(screen.getByTestId("run-of-show-range")).toHaveTextContent("20:00 to 21:00");
    const summary = screen.getByTestId("run-of-show-range").parentElement!;
    expect(summary).toHaveTextContent("1:00:00");
    expect(within(summary).getByText("On plan")).toBeInTheDocument();
    const actions = screen.getByTestId("run-of-show-actions");
    expect(within(actions).getAllByRole("button").map((b) => b.textContent)).toEqual(["Share", "Export"]);
    expect(within(actions).getByRole("link", { name: "Open editor" })).toBeInTheDocument();
    // The actions come before the table in the page.
    const table = screen.getByRole("table");
    expect(actions.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says how far the plan is off and how many rows are not timed", () => {
    setData({ sheet, rows: [row({ id: "r1", duration_seconds: 3900 }), row({ id: "r2", timed: false })] });
    renderTab(true);
    expect(screen.getByText(/over plan/)).toHaveTextContent("5:00 over plan");
    expect(screen.getByText(/not timed/)).toHaveTextContent("1 row not timed");
  });

  describe("sections and notes", () => {
    const ROWS = [
      row({ id: "s1", kind: "section", title: "Pregame", duration_seconds: null }),
      row({ id: "r1", title: "Doors open", duration_seconds: 900 }),
      row({ id: "r2", title: "Anthem", duration_seconds: 180 }),
      row({ id: "s2", kind: "section", title: "Game", duration_seconds: null }),
      row({ id: "r3", title: "First half", duration_seconds: 2400 }),
      row({ id: "n1", kind: "note", title: "Timeouts on the videoboard", duration_seconds: null }),
    ];

    it("shows the spine and jumps to a section's header", () => {
      setData({ sheet, rows: ROWS });
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      renderTab(true);
      expect(screen.getByRole("list", { name: "Sections by length" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Go to Game" }));
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(scroll.mock.contexts[0]).toBe(document.querySelector('[data-section-id="s2"]'));
    });

    it("gives each section header its span and count, and marks notes", () => {
      setData({ sheet, rows: ROWS });
      renderTab(true);
      const pregame = document.querySelector('[data-section-id="s1"]')!;
      expect(pregame).toHaveTextContent("20:00 to 20:18 · 18:00");
      expect(pregame).toHaveTextContent("2 rows");
      expect(document.querySelector('[data-section-id="s2"]')).toHaveTextContent("1 row, 1 note");
      const note = screen.getByText("Timeouts on the videoboard").closest("tr")!;
      expect(note.querySelector("[data-note-icon]")).not.toBeNull();
    });
  });

  describe("focus on one person", () => {
    const PEOPLE = [
      { artist_id: "m", name: "Marcus Bell" },
      { artist_id: "j", name: "Jordan Reyes" },
    ];
    const ROWS = [
      row({ id: "r1", title: "Starting lineups", duration_seconds: 300 }),
      row({ id: "r2", title: "Mascot entrance", duration_seconds: 120, artistIds: ["m"] }),
      row({ id: "n1", kind: "note", title: "Timeouts", duration_seconds: null }),
      row({ id: "r3", title: "Halftime show", duration_seconds: 900, artistIds: ["j", "m"] }),
    ];
    const picker = () => screen.getByRole("button", { name: "Focus on one of the artists" });
    function choose(name: string) {
      fireEvent.keyDown(picker(), { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitemradio", { name }));
    }
    function renderFocus(myArtistId: string | null = null) {
      vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: PEOPLE } as never);
      setData({ sheet, rows: ROWS });
      return renderWithProviders(
        <MemoryRouter>
          <RunOfShowTab showDate={DATE} canEdit={myArtistId === null} myArtistId={myArtistId} />
        </MemoryRouter>,
      );
    }
    beforeEach(() => window.localStorage.clear());

    it("starts on Everyone and lists the people linked on the sheet", () => {
      renderFocus();
      expect(picker()).toHaveTextContent("Everyone");
      fireEvent.keyDown(picker(), { key: "Enter" });
      expect(screen.getAllByRole("menuitemradio").map((i) => i.textContent)).toEqual([
        "Everyone",
        "Marcus Bell",
        "Jordan Reyes",
      ]);
      expect(document.querySelector("[data-faded]")).toBeNull();
    });

    it("tints the person's rows, fills their chips, fades the rest and sums them up", () => {
      renderFocus();
      choose("Marcus Bell");
      expect(picker()).toHaveTextContent("Marcus Bell");
      const tr = (title: string) => screen.getByText(title).closest("tr")!;
      expect(tr("Mascot entrance")).toHaveAttribute("data-focused", "true");
      expect(tr("Halftime show")).toHaveAttribute("data-focused", "true");
      expect(tr("Starting lineups")).toHaveAttribute("data-faded", "true");
      expect(tr("Timeouts")).toHaveAttribute("data-faded", "true");
      expect(tr("Halftime show").querySelector('[data-artist-chip="m"]')).toHaveAttribute("data-focused", "true");
      expect(tr("Halftime show").querySelector('[data-artist-chip="j"]')).not.toHaveAttribute("data-focused");
      expect(screen.getByTestId("run-of-show-focus-summary")).toHaveTextContent(
        "Marcus Bell · 2 rows · first at 20:05 · on for 17:00",
      );
    });

    it("remembers the pick for the sheet", () => {
      const first = renderFocus();
      choose("Jordan Reyes");
      first.unmount();
      const second = renderFocus();
      expect(picker()).toHaveTextContent("Jordan Reyes");
      choose("Everyone");
      second.unmount();
      renderFocus();
      expect(picker()).toHaveTextContent("Everyone");
    });

    it("starts a booked artist on themselves, their chip saying You, in place of a moments box", () => {
      setRole("artist");
      renderFocus("m");
      expect(picker()).toHaveTextContent("Marcus Bell");
      expect(screen.getByTestId("run-of-show-focus-summary")).toHaveTextContent("Marcus Bell · 2 rows");
      const chip = screen.getByText("Mascot entrance").closest("tr")!.querySelector('[data-artist-chip="m"]')!;
      expect(chip).toHaveTextContent("You");
      expect(screen.queryByRole("region", { name: "Your moments" })).not.toBeInTheDocument();
    });

    it("lets the booked artist switch to Everyone and keeps that", () => {
      setRole("artist");
      const { unmount } = renderFocus("m");
      choose("Everyone");
      expect(document.querySelector("[data-faded]")).toBeNull();
      unmount();
      renderFocus("m");
      expect(picker()).toHaveTextContent("Everyone");
    });

    it("counts the first moment from the start when there is no session time", () => {
      vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: PEOPLE } as never);
      setData({ sheet, rows: ROWS });
      renderWithProviders(
        <MemoryRouter>
          <RunOfShowTab showDate={{ ...DATE, session_1: null }} canEdit={false} myArtistId="m" />
        </MemoryRouter>,
      );
      expect(screen.getByTestId("run-of-show-focus-summary")).toHaveTextContent("first 5:00 after the start");
    });

    it("offers no picker when nobody is linked", () => {
      setData({ sheet, rows: [row({ id: "r1" })] });
      renderTab(true);
      expect(screen.queryByRole("button", { name: "Focus on one of the artists" })).not.toBeInTheDocument();
    });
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

  it("shows an editor what to check and edges the row with the problem", () => {
    setData({ sheet, rows: [row({ id: "r1", title: "Halftime", artistIds: ["a2"] }), row({ id: "r2", title: "Lineups", duration_seconds: 0 })] });
    vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [{ artist_id: "a2", name: "Bo Peep" }] } as never);
    renderTab(true);
    expect(screen.getByTestId("run-of-show-checks")).toHaveTextContent("2 to check");
    const rows = screen.getAllByRole("row");
    expect(rows.find((r) => r.dataset.rowId === "r1")).toHaveAttribute("data-problem", "risk");
    expect(rows.find((r) => r.dataset.rowId === "r2")).toHaveAttribute("data-problem", "waiting");
  });

  it("shows readers nothing to check", () => {
    setData({ sheet, rows: [row({ id: "r2", title: "Lineups", duration_seconds: 0 })] });
    renderTab(false);
    expect(screen.queryByTestId("run-of-show-checks")).not.toBeInTheDocument();
    expect(screen.getAllByRole("row").some((r) => r.hasAttribute("data-problem"))).toBe(false);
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
      expect(b).toHaveTextContent("1:20 behind plan");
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
      expect(open).toHaveBeenCalledWith("/run-of-show/sd-1/timer", "run-of-show-timer-s1");
      open.mockRestore();
    });

    it("paused shows the paused pill in the band", () => {
      renderLive({ live: liveState({ state: "paused", pausedAt: ago(10) }) });
      expect(band()!).toHaveTextContent("Paused at Aerial duet");
    });

    it("ended shows the ended pill over the normal tab", () => {
      renderLive({ live: liveState({ state: "ended", currentRowId: null, currentStartedAt: null, endedAt: ago(60) }) });
      expect(band()).not.toBeInTheDocument();
      expect(screen.getByText(/^Last run ended/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Open full view" })).toBeInTheDocument();
      expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).not.toContain("Notes");
    });

    it("not live: exactly today's tab", () => {
      renderLive({ artist: true, live: liveState({ state: "idle", currentRowId: null, currentStartedAt: null }) });
      expect(band()).not.toBeInTheDocument();
      expect(screen.queryByText("Live")).not.toBeInTheDocument();
      expect(screen.queryByText(/Your next moment/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Focus on one of the artists" })).toHaveTextContent("Lena");
      expect(screen.getByRole("link", { name: "Open full view" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Open timer" })).not.toBeInTheDocument();
    });
  });
});
