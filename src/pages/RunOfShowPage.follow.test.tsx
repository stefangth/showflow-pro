import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";

vi.mock("@/components/minis/PageMini", () => ({ PageMini: () => null }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
vi.mock("@/hooks/useRunOfShowActuals", () => ({
  useRunOfShowActuals: () => ({ runs: [], latest: null, isLoading: false, isError: false }),
}));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn(), useEffectiveUserId: vi.fn() }));
vi.mock("@/hooks/useRunOfShowDate", () => ({ useRunOfShowDate: vi.fn() }));
vi.mock("@/hooks/useMyBookingStatusOnDate", () => ({ useMyBookingStatusOnDate: vi.fn() }));
vi.mock("@/hooks/useRunOfShowAccess", () => ({ useRunOfShowAccess: vi.fn() }));
vi.mock("@/hooks/useRunOfShowRealtime", () => ({ useRunOfShowRealtime: vi.fn() }));
vi.mock("@/hooks/useRunOfShowSettings", () => ({
  useRunOfShowSettings: () => ({
    settings: { artistAccess: true, shareLinks: false, defaults: { itemSeconds: 300, shareExpiry: "never" } },
  }),
}));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShow: vi.fn(),
  useRunOfShowArtistNames: vi.fn(),
  useBookedArtistsForDate: vi.fn(),
  useRunOfShowCopySources: () => ({ data: [], isLoading: false, isError: false }),
  useRunOfShowSheetDate: () => ({ data: null }),
  useEnsureRunOfShowSheet: () => ({ mutate: vi.fn(), isPending: false }),
  useCopyRunOfShow: () => ({ mutate: vi.fn(), isPending: false }),
  useClearRunOfShow: () => ({ mutate: vi.fn(), isPending: false }),
  useRunOfShowTemplates: () => ({ data: [], isLoading: false, isError: false }),
  useCopyRunOfShowFromTemplate: () => ({ mutate: vi.fn(), isPending: false }),
  useSaveRunOfShowTemplate: () => ({ mutate: vi.fn(), isPending: false }),
  useRunOfShowVersions: () => ({ data: [], isLoading: false, isError: false }),
  useRunOfShowVersionState: () => ({ data: undefined, isLoading: false, isError: false }),
  useSaveRunOfShowVersion: () => ({ mutate: vi.fn(), isPending: false }),
  useRestoreRunOfShowVersion: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useRunOfShowLive", () => ({ useRunOfShowLive: vi.fn(), useServerNow: vi.fn() }));
vi.mock("@/hooks/useRunOfShowFollow", () => ({ useRunOfShowFollow: vi.fn() }));
vi.mock("@/components/runOfShow/timer/openRunOfShowTimer", () => ({ openRunOfShowTimer: vi.fn() }));
vi.mock("@/hooks/useLiveCallerPresence", () => ({ useLiveCallerPresence: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: vi.fn() }));
vi.mock("@/components/runOfShow/live/useStaleStepToast", () => ({ useStaleStepToast: vi.fn() }));
vi.mock("@/components/runOfShow/RunOfShowGrid", () => ({
  RunOfShowGrid: vi.fn(() => <div data-testid="grid" />),
}));

import { useAuth, useEffectiveUserId } from "@/features/auth/AuthContext";
import { useRunOfShowDate } from "@/hooks/useRunOfShowDate";
import { useMyBookingStatusOnDate } from "@/hooks/useMyBookingStatusOnDate";
import { useRunOfShowAccess } from "@/hooks/useRunOfShowAccess";
import { useRunOfShow, useRunOfShowArtistNames, useBookedArtistsForDate } from "@/hooks/useRunOfShow";
import { useRunOfShowLive, useServerNow } from "@/hooks/useRunOfShowLive";
import { useRunOfShowFollow } from "@/hooks/useRunOfShowFollow";
import { useLiveCallerPresence } from "@/hooks/useLiveCallerPresence";
import { useIsMobile } from "@/hooks/use-mobile";
import { useStaleStepToast } from "@/components/runOfShow/live/useStaleStepToast";
import { openRunOfShowTimer } from "@/components/runOfShow/timer/openRunOfShowTimer";
import RunOfShowPage from "./RunOfShowPage";

/** 20:02:00 Berlin. */
const NOW = Date.parse("2026-03-14T19:02:00Z");
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

const DATE = {
  id: "sd-1",
  date: "2026-03-14",
  session_1: "19:30:00",
  session_2: null,
  session_3: null,
  duration_minutes: 60,
  venue: "Main Hall",
  show: { program: "Gala Night", sub_program: null },
  city: { id: "c1", name: "Berlin" },
};

const row = (over: Record<string, unknown>) => ({
  id: "r", kind: "item", title: "Row", duration_seconds: 300, timed: true, cells: {}, artistIds: [], position: 0, ...over,
});
const SHEET = { id: "s1", columns: [], live_notes_column: null };
const ROWS = [
  row({ id: "r1", title: "Opening", duration_seconds: 600 }),
  row({ id: "r2", title: "Aerial duet", duration_seconds: 270 }),
  row({ id: "r3", title: "Finale", duration_seconds: 1200, artistIds: ["a1"] }),
];

function liveState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: "s1",
    state: "live",
    currentRowId: "r2",
    currentStartedAt: ago(136),
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: ago(800),
    plannedStartAt: ago(800),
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

function setup(opts: { canEdit: boolean; role?: "admin" | "producer" | "artist"; follow?: RunOfShowLiveState | null; editorLive?: RunOfShowLiveState | null }) {
  const role = opts.role ?? "producer";
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role } as never);
  vi.mocked(useEffectiveUserId).mockReturnValue("me");
  vi.mocked(useRunOfShowDate).mockReturnValue({ data: DATE, isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, canView: true, canEdit: opts.canEdit });
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({
    status: role === "artist" ? "confirmed" : null,
    isLoading: false,
    artistId: role === "artist" ? "a1" : null,
  });
  vi.mocked(useRunOfShow).mockReturnValue({
    data: { sheet: SHEET, rows: ROWS },
    isLoading: false,
    isError: false,
    isFetching: false,
  } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useServerNow).mockReturnValue(NOW);
  vi.mocked(useIsMobile).mockReturnValue(false);
  vi.mocked(useLiveCallerPresence).mockReturnValue({ callerOnline: true, absentSeconds: null });
  vi.mocked(useStaleStepToast).mockReturnValue(vi.fn());
  vi.mocked(useRunOfShowLive).mockReturnValue({
    live: opts.editorLive ?? null,
    offsetMs: 0,
    isLoading: false,
    isError: false,
    log: [],
    act: vi.fn(),
    pending: false,
    realtime: { status: null, everSubscribed: false, lastEventAt: 0 },
  } as never);
  vi.mocked(useRunOfShowFollow).mockReturnValue({
    live: opts.follow === undefined ? liveState() : opts.follow,
    offsetMs: 0,
    isError: false,
    reconnecting: false,
    updatedAt: new Date(NOW - 3_000),
    tracking: false,
  });
  return renderWithProviders(
    <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
      <Routes>
        <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const followSwitch = () => screen.queryByRole("switch", { name: "Follow" });

describe("RunOfShowPage follow view (full view for readers)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("a producer without the edit right follows over realtime: header, marked table and sticky footer", () => {
    setup({ canEdit: false, role: "producer" });
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: true, enabled: true });
    expect(screen.getByText("Live")).toBeInTheDocument();
    // 2:14 left on Aerial duet, then 20:00 of Finale: ends about 20:24 Berlin.
    expect(screen.getByText(/Ends about/)).toHaveTextContent("Ends about 20:24");
    const current = document.querySelector('[data-live="current"]')!;
    expect(current).toHaveTextContent("Aerial duet");
    expect(current).toHaveTextContent("2:14");
    expect(current.querySelector("[data-follow-fill]")).not.toBeNull();
    expect(document.querySelector('[data-live="done"]')).toHaveTextContent("Opening");
    expect(followSwitch()).toBeChecked();
    expect(followSwitch()!.closest("[data-follow-footer]")!.className).toMatch(/sticky/);
    // 20:01:57 in the viewer's zone (Berlin in these tests).
    expect(screen.getByText(/Updated/)).toHaveTextContent(/Updated \d\d:01:57/);
    expect(screen.queryByRole("region", { name: "Live" })).not.toBeInTheDocument();
  });

  it("a booked artist follows over the polled read", () => {
    setup({ canEdit: false, role: "artist" });
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: false, enabled: true });
    expect(followSwitch()).toBeInTheDocument();
  });

  it("a booked artist sees their next moment and can open the timer", () => {
    setup({ canEdit: false, role: "artist" });
    // Finale starts after the 2:14 left on Aerial duet: about 20:04 Berlin.
    expect(screen.getByTestId("artist-next-moment")).toHaveTextContent("Your next moment: Finale at about 20:04");
    fireEvent.click(screen.getByRole("button", { name: "Open timer" }));
    expect(openRunOfShowTimer).toHaveBeenCalledWith("sd-1", "s1");
    expect(document.querySelector('tr[data-mine="true"]')).toHaveTextContent("Finale");
    expect(document.querySelectorAll('tr[data-mine="true"]')).toHaveLength(1);
  });

  it("staff following never get the next moment line", () => {
    setup({ canEdit: false, role: "producer" });
    expect(screen.queryByTestId("artist-next-moment")).not.toBeInTheDocument();
  });

  it("before the show a booked artist sees when they are on and can narrow to their rows", () => {
    setup({ canEdit: false, role: "artist", follow: null });
    expect(screen.getByTestId("artist-first-moment")).toHaveTextContent("You are on at 19:44 in Finale.");
    const table = () => within(screen.getByRole("table"));
    expect(table().getByText("Opening")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Only my rows" }));
    expect(table().queryByText("Opening")).not.toBeInTheDocument();
    expect(table().getByText("Finale")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All rows" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows Jump to now once the viewer scrolls away, and it turns Follow back on", () => {
    setup({ canEdit: false });
    expect(screen.queryByRole("button", { name: "Jump to now" })).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: 120 }));
    });
    expect(followSwitch()).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Jump to now" }));
    expect(followSwitch()).toBeChecked();
    expect(screen.queryByRole("button", { name: "Jump to now" })).not.toBeInTheDocument();
  });

  it("paused keeps the follow view with the paused pill", () => {
    setup({ canEdit: false, follow: liveState({ state: "paused", pausedAt: ago(5) }) });
    expect(screen.getByText("Paused at Aerial duet")).toBeInTheDocument();
    expect(followSwitch()).toBeInTheDocument();
  });

  it("ended: the normal sheet with the ended pill, no marks and no footer", () => {
    setup({ canEdit: false, follow: liveState({ state: "ended", currentRowId: null, currentStartedAt: null, endedAt: ago(60) }) });
    expect(screen.getByText(/^Ended/)).toBeInTheDocument();
    expect(document.querySelector("[data-live]")).toBeNull();
    expect(followSwitch()).not.toBeInTheDocument();
    expect(screen.getByText("Planned start")).toBeInTheDocument();
  });

  it("idle: the read view is unchanged", () => {
    setup({ canEdit: false, follow: liveState({ state: "idle", currentRowId: null, currentStartedAt: null }) });
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(followSwitch()).not.toBeInTheDocument();
    expect(document.querySelector("[data-live]")).toBeNull();
  });

  it("editors keep B1's live bar and never get the follow view", () => {
    setup({ canEdit: true, role: "admin", editorLive: liveState({ callerUserId: "someone", runId: "run-1", stepSeq: 1 }) });
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: true, enabled: false });
    expect(screen.getByRole("region", { name: "Live" })).toBeInTheDocument();
    expect(followSwitch()).not.toBeInTheDocument();
    expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
  });
});
