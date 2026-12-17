import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
import type { ActualRun } from "@/lib/runOfShow/actuals";

vi.mock("@/components/minis/PageMini", () => ({ PageMini: () => null }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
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
vi.mock("@/hooks/useRunOfShowActuals", () => ({ useRunOfShowActuals: vi.fn() }));
vi.mock("@/hooks/useLiveCallerPresence", () => ({ useLiveCallerPresence: vi.fn() }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: vi.fn() }));
vi.mock("@/components/runOfShow/live/useStaleStepToast", () => ({ useStaleStepToast: vi.fn() }));
vi.mock("@/components/runOfShow/RunOfShowGrid", () => ({
  RunOfShowGrid: () => <div data-testid="grid" />,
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
import { useRunOfShowFollow } from "@/hooks/useRunOfShowFollow";
import { useRunOfShowActuals } from "@/hooks/useRunOfShowActuals";
import { useLiveCallerPresence } from "@/hooks/useLiveCallerPresence";
import { useIsMobile } from "@/hooks/use-mobile";
import RunOfShowPage from "./RunOfShowPage";

const NOW = Date.parse("2026-12-19T22:00:00Z");

const DATE = {
  id: "sd-1",
  date: "2026-12-19",
  session_1: "19:30:00",
  session_2: null,
  session_3: null,
  duration_minutes: 60,
  venue: "Tempodrom, Halle 2",
  show: { program: "Gala Night", sub_program: null },
  city: { id: "c1", name: "Berlin" },
};
const row = (over: Record<string, unknown>) => ({
  id: "r", kind: "item", title: "Row", duration_seconds: 300, timed: true, cells: {}, artistIds: [], position: 0, ...over,
});
const SHEET = { id: "s1", columns: [{ key: "cue", label: "Cue", width: 160, visible: true }], live_notes_column: null };
const ROWS = [row({ id: "r1", title: "Opening" }), row({ id: "r2", title: "Act one", position: 1 })];

/** 19:31:07 Berlin, two rows, closed. */
const run = (runId: string, startedAt: string, kind: ActualRun["kind"] = "show"): ActualRun => {
  const t0 = Date.parse(startedAt);
  const iso = (s: number) => new Date(t0 + s * 1000).toISOString();
  const entries = [
    { runId, rowId: "r1", title: "Opening", plannedSeconds: 300, startedAt: iso(0), endedAt: iso(330), pausedSeconds: 0 },
    { runId, rowId: "r2", title: "Act one", plannedSeconds: 300, startedAt: iso(330), endedAt: iso(600), pausedSeconds: 0 },
  ];
  return { runId, kind, startedAt: iso(0), endedAt: iso(600), entries };
};
const LATEST_RUN = run("run-2", "2026-12-19T18:31:07Z");
const OLDER_RUN = run("run-1", "2026-12-18T13:02:00Z", "rehearsal");

function latestState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: "s1", state: "ended", currentRowId: null, currentStartedAt: null, pausedAt: null, pausedSeconds: 0,
    showStartedAt: LATEST_RUN.startedAt, plannedStartAt: "2026-12-19T18:30:00Z", endedAt: LATEST_RUN.endedAt,
    callerUserId: "u2", stepSeq: 4, keepTimes: true, runId: "run-2", session: 1,
    updatedAt: new Date(NOW).toISOString(), lastActivityAt: new Date(NOW).toISOString(), callerName: "Anna K.",
    ...over,
  };
}

function setup(opts: { role?: string; canEdit?: boolean; runs?: ActualRun[]; live?: RunOfShowLiveState } = {}) {
  const role = opts.role ?? "admin";
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role, currentOrg: { id: "org-1" } } as never);
  vi.mocked(useEffectiveUserId).mockReturnValue("me");
  vi.mocked(useRunOfShowDate).mockReturnValue({ data: DATE, isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, canView: true, canEdit: opts.canEdit ?? true });
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({ status: null, isLoading: false, artistId: null });
  vi.mocked(useRunOfShow).mockReturnValue({
    data: { sheet: SHEET, rows: ROWS }, isLoading: false, isError: false, isFetching: false,
  } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useServerNow).mockReturnValue(NOW);
  vi.mocked(useIsMobile).mockReturnValue(false);
  vi.mocked(useLiveCallerPresence).mockReturnValue({ callerOnline: true, absentSeconds: null });
  vi.mocked(useRunOfShowLive).mockReturnValue({
    live: opts.live ?? latestState(), offsetMs: 0, isLoading: false, isError: false, log: [],
    act: vi.fn() as never, pending: false, realtime: { status: null, everSubscribed: false, lastEventAt: 0 },
  } as never);
  vi.mocked(useRunOfShowFollow).mockReturnValue({
    live: null, offsetMs: 0, isError: false, reconnecting: false, updatedAt: null, tracking: false,
  } as never);
  vi.mocked(useRunOfShowActuals).mockReturnValue({
    runs: opts.runs ?? [LATEST_RUN], latest: latestState(), isLoading: false, isError: false,
  });
  return renderWithProviders(tree());
}

const tree = () => (
  <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
    <Routes>
      <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
    </Routes>
  </MemoryRouter>
);

const switchActual = () => screen.queryByRole("tab", { name: "Actual vs plan" });

describe("RunOfShowPage actual vs plan", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["an admin", { role: "admin", canEdit: true }],
    ["a producer without the edit right", { role: "producer", canEdit: false }],
  ])("%s switches to the summary and table, and the grid steps aside", (_n, o) => {
    setup(o);
    expect(useRunOfShowActuals).toHaveBeenLastCalledWith(expect.objectContaining({ sheetId: "s1", enabled: true }));
    expect(screen.getByRole("tab", { name: "Plan" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument();
    expect(screen.getByText(/^Planned start$/i)).toBeInTheDocument();
    fireEvent.click(switchActual()!);
    expect(screen.getByRole("region", { name: "Summary" })).toBeInTheDocument();
    // The plan strip steps aside: the summary carries the planned times.
    expect(screen.queryByText(/^Planned start$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByTestId("grid")).not.toBeInTheDocument();
    expect(screen.queryByTestId("read-table")).not.toBeInTheDocument();
    expect(screen.getByText(/called by Anna K\./)).toBeInTheDocument();
    expect(screen.getByText(/Tempodrom, Halle 2/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export with actual times" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(screen.queryByRole("button", { name: "Export with actual times" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument();
  });

  it("an older run shows no called by (approval item E)", () => {
    setup({ runs: [OLDER_RUN] });
    fireEvent.click(switchActual()!);
    expect(screen.getByRole("region", { name: "Summary" })).toBeInTheDocument();
    expect(screen.queryByText(/called by/)).not.toBeInTheDocument();
  });

  it("two runs: a picker, newest first, and switching rebuilds the table (approval item A)", () => {
    setup({ runs: [LATEST_RUN, OLDER_RUN] });
    fireEvent.click(switchActual()!);
    const picker = screen.getByRole("combobox", { name: "Run" });
    expect(picker).toHaveTextContent("Show, Sat 19 Dec, 19:31");
    expect(screen.getByText(/called by Anna K\./)).toBeInTheDocument();
    fireEvent.keyDown(picker, { key: "ArrowDown" });
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Show, Sat 19 Dec, 19:31", "Rehearsal, Fri 18 Dec, 14:02"]);
    fireEvent.click(screen.getByRole("option", { name: "Rehearsal, Fri 18 Dec, 14:02" }));
    expect(screen.getByRole("combobox", { name: "Run" })).toHaveTextContent("Rehearsal, Fri 18 Dec, 14:02");
    expect(screen.queryByText(/called by/)).not.toBeInTheDocument();
  });

  it("one run: no picker", () => {
    setup();
    expect(screen.queryByRole("combobox", { name: "Run" })).not.toBeInTheDocument();
  });

  it("no closed run: no switch", () => {
    setup({ runs: [] });
    expect(screen.queryByRole("tab", { name: "Plan" })).not.toBeInTheDocument();
    expect(switchActual()).not.toBeInTheDocument();
  });

  it.each(["live", "paused"] as const)("%s: no switch, the live bar as today", (state) => {
    setup({
      live: latestState({
        state, currentRowId: "r1", currentStartedAt: new Date(NOW - 60_000).toISOString(),
        pausedAt: state === "paused" ? new Date(NOW - 10_000).toISOString() : null, endedAt: null, callerUserId: "me",
      }),
    });
    expect(switchActual()).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Live" })).toBeInTheDocument();
  });

  it("an artist: no switch, no summary, the hook is disabled, and no actual time is on the page", () => {
    // Even if the hook handed back runs, an artist must see none of them.
    setup({ role: "artist", canEdit: false, runs: [LATEST_RUN] });
    expect(useRunOfShowActuals).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    expect(switchActual()).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export with actual times" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Took/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\d\d:\d\d:\d\d/)).not.toBeInTheDocument();
  });

  it("when the sheet goes live and then ends, the view is back on Plan, not Actual", () => {
    const view = setup();
    fireEvent.click(switchActual()!);
    expect(screen.getByRole("region", { name: "Summary" })).toBeInTheDocument();
    const liveState = latestState({
      state: "live", currentRowId: "r1", currentStartedAt: new Date(NOW - 60_000).toISOString(),
      endedAt: null, callerUserId: "me",
    });
    const mockLive = (live: RunOfShowLiveState) =>
      vi.mocked(useRunOfShowLive).mockReturnValue({
        live, offsetMs: 0, isLoading: false, isError: false, log: [],
        act: vi.fn() as never, pending: false, realtime: { status: null, everSubscribed: false, lastEventAt: 0 },
      } as never);
    mockLive(liveState);
    view.rerender(tree());
    expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument();
    mockLive(latestState());
    view.rerender(tree());
    expect(screen.getByRole("tab", { name: "Plan" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Summary" })).not.toBeInTheDocument();
  });
});
