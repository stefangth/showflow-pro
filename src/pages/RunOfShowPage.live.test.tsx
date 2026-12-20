import { describe, it, expect, vi, beforeEach } from "vitest";
import { act as rtlAct, fireEvent, screen, within } from "@testing-library/react";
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
    settings: { artistAccess: false, shareLinks: false, defaults: { itemSeconds: 300, shareExpiry: "never" } },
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
  // Templates (#437) have their own tests; here none exist.
  useRunOfShowTemplates: () => ({ data: [], isLoading: false, isError: false }),
  useCopyRunOfShowFromTemplate: () => ({ mutate: vi.fn(), isPending: false }),
  useSaveRunOfShowTemplate: () => ({ mutate: vi.fn(), isPending: false }),
  // History stays closed in these tests.
  useRunOfShowVersions: () => ({ data: [], isLoading: false, isError: false }),
  useRunOfShowVersionState: () => ({ data: undefined, isLoading: false, isError: false }),
  useSaveRunOfShowVersion: () => ({ mutate: vi.fn(), isPending: false }),
  useRestoreRunOfShowVersion: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useRunOfShowLive", () => ({ useRunOfShowLive: vi.fn(), useServerNow: vi.fn() }));
vi.mock("@/hooks/useLiveCallerPresence", () => ({ useLiveCallerPresence: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: vi.fn() }));
vi.mock("@/components/runOfShow/live/useStaleStepToast", () => ({ useStaleStepToast: vi.fn() }));
// The grid and the read table have their own tests; here they only record what the page passes.
vi.mock("@/components/runOfShow/RunOfShowGrid", () => ({
  RunOfShowGrid: vi.fn(() => <div data-testid="grid" />),
}));
vi.mock("@/components/runOfShow/RunOfShowReadTable", () => ({
  RunOfShowReadTable: () => <div data-testid="read-table" />,
}));

import { useAuth, useEffectiveUserId } from "@/features/auth/AuthContext";
import { useRunOfShowDate } from "@/hooks/useRunOfShowDate";
import { useMyBookingStatusOnDate } from "@/hooks/useMyBookingStatusOnDate";
import { useRunOfShowAccess } from "@/hooks/useRunOfShowAccess";
import { useRunOfShow, useRunOfShowArtistNames, useBookedArtistsForDate } from "@/hooks/useRunOfShow";
import { useRunOfShowLive, useServerNow } from "@/hooks/useRunOfShowLive";
import { useLiveCallerPresence } from "@/hooks/useLiveCallerPresence";
import { useIsMobile } from "@/hooks/use-mobile";
import { useStaleStepToast } from "@/components/runOfShow/live/useStaleStepToast";
import { RunOfShowGrid } from "@/components/runOfShow/RunOfShowGrid";
import RunOfShowPage from "./RunOfShowPage";

const NOW = Date.parse("2026-03-14T19:00:00Z");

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

const SHEET = {
  id: "s1",
  columns: [
    { key: "cue", label: "Cue", width: 160, visible: true },
    { key: "light", label: "Light", width: 160, visible: false },
  ],
  live_notes_column: "cue" as string | null,
};
const ROWS = [
  row({ id: "r1", title: "Opening", cells: { cue: "Haze on", light: "Blue wash" }, artistIds: ["a1", "a2"] }),
  row({ id: "r2", title: "Act one", cells: { cue: "Spot SR" } }),
];

function liveState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: "s1",
    state: "live",
    currentRowId: "r1",
    currentStartedAt: new Date(NOW - 60_000).toISOString(),
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: new Date(NOW - 60_000).toISOString(),
    plannedStartAt: new Date(NOW - 60_000).toISOString(),
    endedAt: null,
    callerUserId: "me",
    stepSeq: 2,
    keepTimes: true,
    runId: "run-1",
    session: 1,
    updatedAt: new Date(NOW).toISOString(),
    lastActivityAt: new Date(NOW).toISOString(),
    callerName: "Ada",
    ...over,
  };
}

type LiveHook = ReturnType<typeof useRunOfShowLive>;

let liveHook: LiveHook;
let actSpy: ReturnType<typeof vi.fn>;
let staleSpy: ReturnType<typeof vi.fn>;

function mockLive(live: RunOfShowLiveState | null, over: Partial<LiveHook> = {}) {
  liveHook = {
    live,
    offsetMs: 0,
    isLoading: false,
    isError: false,
    log: live?.currentRowId ? [{ rowId: live.currentRowId, startedAt: live.currentStartedAt!, endedAt: null, pausedSeconds: 0 }] : [],
    act: actSpy as unknown as LiveHook["act"],
    pending: false,
    realtime: { status: null, everSubscribed: false, lastEventAt: 0 },
    ...over,
  };
  vi.mocked(useRunOfShowLive).mockImplementation(() => liveHook);
}

function setup(opts: {
  live?: RunOfShowLiveState | null;
  liveOver?: Partial<LiveHook>;
  canEdit?: boolean;
  mobile?: boolean;
  me?: string;
  absentSeconds?: number | null;
  sheet?: typeof SHEET;
} = {}) {
  const canEdit = opts.canEdit ?? true;
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === "admin" } as never);
  vi.mocked(useEffectiveUserId).mockReturnValue(opts.me ?? "me");
  vi.mocked(useRunOfShowDate).mockReturnValue({ data: DATE, isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, canView: true, canEdit });
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({ status: null, isLoading: false, artistId: null });
  vi.mocked(useRunOfShow).mockReturnValue({
    data: { sheet: opts.sheet ?? SHEET, rows: ROWS },
    isLoading: false,
    isError: false,
    isFetching: false,
  } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({
    data: [
      { artist_id: "a1", name: "Sara Lind" },
      { artist_id: "a2", name: "Tom Berg" },
    ],
  } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useServerNow).mockReturnValue(NOW);
  vi.mocked(useIsMobile).mockReturnValue(opts.mobile ?? false);
  vi.mocked(useLiveCallerPresence).mockReturnValue({
    callerOnline: opts.absentSeconds == null || opts.absentSeconds === 0,
    absentSeconds: opts.absentSeconds ?? null,
  });
  mockLive(opts.live === undefined ? liveState({ state: "idle", currentRowId: null, runId: null }) : opts.live, opts.liveOver);
  const ui = (
    <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
      <Routes>
        <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
      </Routes>
    </MemoryRouter>
  );
  const utils = renderWithProviders(ui);
  return { ...utils, rerenderPage: () => utils.rerender(ui) };
}

const lastGridProps = () => vi.mocked(RunOfShowGrid).mock.calls.at(-1)![0];
const liveBar = () => screen.queryByRole("region", { name: "Live" });
const planStrip = () => screen.queryByText("Planned start");

describe("RunOfShowPage live show calling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    actSpy = vi.fn().mockResolvedValue({ ok: true, reason: null, state: liveState(), serverNow: new Date(NOW).toISOString() });
    staleSpy = vi.fn();
    vi.mocked(useStaleStepToast).mockReturnValue(staleSpy);
  });

  it("an editor sees the plan strip and Go live while not live, and the grid gets no live marks", () => {
    setup();
    expect(planStrip()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go live" })).toBeInTheDocument();
    expect(liveBar()).not.toBeInTheDocument();
    expect(lastGridProps().live).toBeUndefined();
    expect(useRunOfShowLive).toHaveBeenLastCalledWith("s1", true);
  });

  it("puts Go live last in the toolbar's action group", () => {
    setup();
    const group = screen.getByTestId("run-of-show-toolbar-actions");
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons[buttons.length - 1]).toHaveAccessibleName("Go live");
  });

  it("tells an editor when the live state could not be loaded, instead of silently dropping Go live", () => {
    setup({ liveOver: { isError: true } });
    expect(screen.getByRole("alert")).toHaveTextContent("The live state could not be loaded. Reload the page to try again.");
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
    expect(planStrip()).toBeInTheDocument();
  });

  it("shows no live error to a reader who cannot edit", () => {
    setup({ canEdit: false, liveOver: { isError: true } });
    expect(screen.queryByText(/live state could not be loaded/)).not.toBeInTheDocument();
  });

  it("Go live starts the picked session", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    // 2026-03-14 is not today: the rehearsal prompt asks first.
    await rtlAct(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Go live now" }));
    });
    expect(actSpy).toHaveBeenCalledWith({ kind: "start", session: 1, keepTimes: false });
  });

  it("while live the live bar replaces the plan strip and Go live, and the grid gets live marks", () => {
    setup({ live: liveState() });
    expect(liveBar()).toBeInTheDocument();
    expect(planStrip()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
    const live = lastGridProps().live!;
    expect(live.statuses.get("r1")).toBe("current");
    expect(live.statuses.get("r2")).toBe("next");
    expect(live.progress).toBeCloseTo(60 / 300);
    expect(live.actual.get("r1")).toBe(60);
  });

  it("a paused run also shows the live bar", () => {
    setup({ live: liveState({ state: "paused", pausedAt: new Date(NOW).toISOString() }) });
    expect(liveBar()).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
  });

  it("an ended run shows the plan strip and Go live again", () => {
    setup({ live: liveState({ state: "ended", currentRowId: null, endedAt: new Date(NOW).toISOString() }) });
    expect(liveBar()).not.toBeInTheDocument();
    expect(planStrip()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go live" })).toBeInTheDocument();
    expect(lastGridProps().live).toBeUndefined();
  });

  it("a failed live read shows nothing live and keeps the plan strip", () => {
    setup({ live: liveState(), liveOver: { isError: true } });
    expect(liveBar()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
    expect(planStrip()).toBeInTheDocument();
    expect(lastGridProps().live).toBeUndefined();
  });

  it("the current row shows the visible notes column clamped to three lines, not the live bar", () => {
    setup({ live: liveState() });
    expect(screen.queryByText("Cue: Haze on")).not.toBeInTheDocument();
    const live = lastGridProps().live!;
    expect(live.notesKey).toBe("cue");
    expect(typeof live.currentRef).toBe("function");
  });

  it("the live bar sticks to the top of the page in place of the plan strip", () => {
    setup({ live: liveState() });
    const sticky = screen.getByTestId("live-bar-sticky");
    expect(sticky).toHaveClass("sticky", "top-0");
    expect(within(sticky).getByRole("region", { name: "Live" })).toBeInTheDocument();
  });

  it("hands the grid the time left on the current row", () => {
    setup({ live: liveState() });
    // r1 (5:00) started a minute ago.
    expect(lastGridProps().live!.remaining).toBe(240);
  });

  it("a hidden notes column shows no notes line", () => {
    setup({ live: liveState(), sheet: { ...SHEET, live_notes_column: "light" } });
    expect(screen.queryByText(/Blue wash/)).not.toBeInTheDocument();
  });

  it("the caller has Next; another editor gets Take over calling, which takes over", () => {
    const { unmount } = setup({ live: liveState() });
    expect(screen.getByRole("button", { name: /Next/ })).toBeInTheDocument();
    unmount();
    setup({ live: liveState({ callerUserId: "other" }) });
    expect(screen.queryByRole("button", { name: /Next/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take over calling" }));
    expect(actSpy).toHaveBeenCalledWith({ kind: "takeOver" });
  });

  it("presence follows the run for an editor, and the amber banner offers take over after 30 seconds", () => {
    setup({ live: liveState({ callerUserId: "other" }), absentSeconds: 45 });
    expect(useLiveCallerPresence).toHaveBeenLastCalledWith("s1", expect.objectContaining({ state: "live" }), "me");
    expect(screen.getByText(/screen stopped answering\.$/)).toBeInTheDocument();
    expect(screen.getByText(/still on Opening/)).toBeInTheDocument();
    const takeOvers = screen.getAllByRole("button", { name: "Take over calling" });
    expect(takeOvers).toHaveLength(2);
    fireEvent.click(takeOvers[0]);
    expect(actSpy).toHaveBeenCalledWith({ kind: "takeOver" });
  });

  it("tells a former caller who is calling now, and forgets it on a new run", () => {
    const { rerenderPage } = setup({ live: liveState() });
    expect(screen.queryByText(/is calling the/)).not.toBeInTheDocument();
    mockLive(liveState({ callerUserId: "other", callerName: "Ben", stepSeq: 3 }));
    rerenderPage();
    expect(screen.getByText(/Ben is calling the/)).toBeInTheDocument();
    mockLive(liveState({ callerUserId: "other", callerName: "Ben", runId: "run-2", stepSeq: 1 }));
    rerenderPage();
    expect(screen.queryByText(/is calling the/)).not.toBeInTheDocument();
  });

  it("a refused step goes to the stale toast with an undo that steps back", async () => {
    const before = liveState();
    const refused = {
      ok: false,
      reason: "stale",
      state: liveState({ currentRowId: "r2", callerUserId: "other", stepSeq: 3 }),
      serverNow: new Date(NOW).toISOString(),
    };
    actSpy.mockResolvedValueOnce(refused);
    setup({ live: before });
    await rtlAct(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    });
    expect(actSpy).toHaveBeenCalledWith({ kind: "step", dir: "next" });
    expect(staleSpy).toHaveBeenCalledTimes(1);
    const [stateBefore, result, undo] = staleSpy.mock.calls[0];
    expect(stateBefore).toBe(before);
    expect(result).toBe(refused);
    actSpy.mockClear();
    actSpy.mockResolvedValueOnce({ ok: true, state: liveState(), serverNow: new Date(NOW).toISOString() });
    await rtlAct(async () => {
      await undo();
    });
    expect(actSpy.mock.calls.map((c) => c[0])).toEqual([
      { kind: "takeOver" },
      { kind: "step", dir: "back" },
    ]);
    // The toast names rows by title through a stable lookup.
    const titleFor = vi.mocked(useStaleStepToast).mock.calls.at(-1)![1];
    expect(titleFor("r2")).toBe("Act one");
    expect(titleFor("gone")).toBeNull();
  });

  it("the undo sends no Back when the take over is refused", async () => {
    const refused = {
      ok: false,
      reason: "stale",
      state: liveState({ callerUserId: "other", stepSeq: 3 }),
      serverNow: new Date(NOW).toISOString(),
    };
    actSpy.mockResolvedValueOnce(refused);
    setup({ live: liveState() });
    await rtlAct(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    });
    const undo = staleSpy.mock.calls[0][2];
    actSpy.mockClear();
    actSpy.mockResolvedValueOnce(refused);
    await rtlAct(async () => {
      await undo();
    });
    expect(actSpy.mock.calls.map((c) => c[0])).toEqual([{ kind: "takeOver" }]);
  });

  it("an accepted step does not toast", async () => {
    setup({ live: liveState() });
    await rtlAct(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    });
    expect(staleSpy).not.toHaveBeenCalled();
  });

  it("on a phone the caller sees the phone layout, and View sheet shows the page with the live bar", () => {
    setup({ live: liveState(), mobile: true });
    expect(screen.getByRole("button", { name: "View sheet" })).toBeInTheDocument();
    expect(screen.getByText("Sara Lind, Tom Berg")).toBeInTheDocument();
    expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View sheet" }));
    expect(screen.getByTestId("grid")).toBeInTheDocument();
    expect(liveBar()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View sheet" })).not.toBeInTheDocument();
  });

  it("the live bar's Open timer opens the timer page in its own named window", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    setup({ live: liveState() });
    fireEvent.click(within(liveBar()!).getByRole("button", { name: "Open timer" }));
    expect(open).toHaveBeenCalledWith("/run-of-show/sd-1/timer", "run-of-show-timer-s1");
    open.mockRestore();
  });

  it("the caller's phone layout does not offer Open timer", () => {
    setup({ live: liveState(), mobile: true });
    expect(screen.getByRole("button", { name: "View sheet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open timer" })).not.toBeInTheDocument();
  });

  it("a non-caller on a phone sees the normal page", () => {
    setup({ live: liveState({ callerUserId: "other" }), mobile: true });
    expect(screen.queryByRole("button", { name: "View sheet" })).not.toBeInTheDocument();
    expect(screen.getByTestId("grid")).toBeInTheDocument();
    expect(liveBar()).toBeInTheDocument();
  });

  it("a reader sees neither Go live nor the live bar, and the live query and presence are off", () => {
    setup({ canEdit: false, live: null });
    expect(screen.queryByRole("button", { name: "Go live" })).not.toBeInTheDocument();
    expect(liveBar()).not.toBeInTheDocument();
    expect(planStrip()).toBeInTheDocument();
    expect(useRunOfShowLive).toHaveBeenLastCalledWith("s1", false);
    expect(useLiveCallerPresence).toHaveBeenLastCalledWith("s1", null, "me");
  });
});
