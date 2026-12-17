import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";

vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true, useEntitlements: vi.fn() }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn(), useEffectiveUserId: vi.fn() }));
vi.mock("@/hooks/useRunOfShowDate", () => ({ useRunOfShowDate: vi.fn() }));
vi.mock("@/hooks/useMyBookingStatusOnDate", () => ({ useMyBookingStatusOnDate: vi.fn() }));
vi.mock("@/hooks/useRunOfShowAccess", () => ({ useRunOfShowAccess: vi.fn() }));
vi.mock("@/hooks/useRunOfShowRealtime", () => ({ useRunOfShowRealtime: vi.fn() }));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShow: vi.fn(),
  useRunOfShowArtistNames: vi.fn(),
  useBookedArtistsForDate: vi.fn(),
}));
vi.mock("@/hooks/useRunOfShowLive", () => ({ useRunOfShowLive: vi.fn(), useServerNow: vi.fn() }));
vi.mock("@/hooks/useRunOfShowFollow", () => ({ useRunOfShowFollow: vi.fn() }));

import i18n from "@/i18n";
import { STORAGE_KEY } from "@/i18n/config";
import { VOCABULARY } from "@/lib/orgKind";
import { useAuth } from "@/features/auth/AuthContext";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useRunOfShowDate } from "@/hooks/useRunOfShowDate";
import { useMyBookingStatusOnDate } from "@/hooks/useMyBookingStatusOnDate";
import { useRunOfShowAccess } from "@/hooks/useRunOfShowAccess";
import { useRunOfShow, useRunOfShowArtistNames, useBookedArtistsForDate } from "@/hooks/useRunOfShow";
import { useRunOfShowLive, useServerNow } from "@/hooks/useRunOfShowLive";
import { useRunOfShowFollow } from "@/hooks/useRunOfShowFollow";
import { useRunOfShowRealtime } from "@/hooks/useRunOfShowRealtime";
import RunOfShowTimerPage from "./RunOfShowTimerPage";

/** 20:03:16 Berlin on the show day. */
const NOW = Date.parse("2026-12-16T19:03:16Z");
const ago = (s: number) => new Date(NOW - s * 1000).toISOString();

const DATE = {
  id: "sd-1",
  date: "2026-12-16",
  session_1: "19:30:00",
  session_2: null,
  session_3: null,
  duration_minutes: null,
  venue: "Main Hall",
  show: { program: "Moonlight Revue", sub_program: null },
  city: { id: "c1", name: "Berlin", time_zone: "Europe/Berlin" },
};

const row = (over: Record<string, unknown>) => ({
  id: "r", kind: "item", title: "Row", duration_seconds: 300, timed: true, cells: {}, artistIds: [], position: 0, ...over,
});
const SHEET = { id: "s1", columns: [], live_notes_column: null, builtin_columns: {} };
const ROWS = [
  row({ id: "r1", title: "Walk in music", duration_seconds: 600 }),
  row({ id: "r2", title: "Aerial duet", duration_seconds: 270 }),
  row({ id: "r3", title: "Act one main block", duration_seconds: 2700 }),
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

function setup(opts: {
  role?: "admin" | "producer" | "artist";
  canView?: boolean;
  live?: RunOfShowLiveState | null;
  sheet?: Record<string, unknown>;
  now?: number;
  reconnecting?: boolean;
  org?: { org_kind: "production" | "staffing" } | null;
  features?: string[];
  entitlementsLoading?: boolean;
} = {}) {
  const role = opts.role ?? "producer";
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role, currentOrg: opts.org ?? null } as never);
  vi.mocked(useEntitlements).mockReturnValue({
    features: new Set(opts.features ?? []),
    isLoading: opts.entitlementsLoading ?? false,
  } as never);
  vi.mocked(useRunOfShowDate).mockReturnValue({ data: DATE, isLoading: false, isError: false } as never);
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({ status: role === "artist" ? "confirmed" : null, isLoading: false } as never);
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, canView: opts.canView ?? true, canEdit: false });
  vi.mocked(useRunOfShow).mockReturnValue({
    data: { sheet: opts.sheet ?? SHEET, rows: ROWS },
    isLoading: false,
    isError: false,
    isFetching: false,
  } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useServerNow).mockReturnValue(opts.now ?? NOW);
  vi.mocked(useRunOfShowFollow).mockReturnValue({
    live: opts.live === undefined ? liveState() : opts.live,
    offsetMs: 0,
    isError: false,
    reconnecting: opts.reconnecting ?? false,
    updatedAt: new Date(NOW),
    tracking: false,
  });
  return renderWithProviders(ui());
}

function ui() {
  return (
    <MemoryRouter initialEntries={["/run-of-show/sd-1/timer"]}>
      <Routes>
        <Route path="/run-of-show/:showDateId/timer" element={<RunOfShowTimerPage />} />
      </Routes>
    </MemoryRouter>
  );
}

/** Entitlements finish loading after the first render, as they do in the app. */
function entitlementsLoad(features: string[]) {
  vi.mocked(useEntitlements).mockReturnValue({ features: new Set(features), isLoading: false } as never);
}

const timer = () => screen.queryByRole("timer", { name: "Speaker timer" });

describe("RunOfShowTimerPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(async () => {
    localStorage.removeItem(STORAGE_KEY);
    await i18n.changeLanguage("en");
  });

  it("renders English when German is stored but the org lacks language_packages", async () => {
    localStorage.setItem(STORAGE_KEY, "de");
    await i18n.changeLanguage("de");
    const { rerender } = setup({ org: { org_kind: "production" }, entitlementsLoading: true });
    // While entitlements load only the skeleton renders, so no German content can show.
    expect(screen.getByTestId("run-of-show-timer-loading")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    entitlementsLoad([]);
    rerender(ui());
    await waitFor(() => expect(i18n.language).toBe("en"));
    expect(timer()).toHaveAccessibleName("Speaker timer");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("de");
  });

  it("keeps German when the org is entitled and uses the org's vocabulary", async () => {
    localStorage.setItem(STORAGE_KEY, "de");
    await i18n.changeLanguage("de");
    const { rerender, unmount } = setup({ org: { org_kind: "staffing" }, entitlementsLoading: true });
    entitlementsLoad(["language_packages"]);
    rerender(ui());
    await waitFor(() => expect(i18n.language).toBe("de"));
    expect(i18n.options.interpolation?.defaultVariables).toBe(VOCABULARY.staffing.de);
    unmount();
    expect(i18n.options.interpolation?.defaultVariables).toBe(VOCABULARY.production.de);
  });

  it("a viewer without the view right sees the not-found screen and nothing is read", () => {
    setup({ canView: false });
    expect(screen.getByText("This sheet could not be found.")).toBeInTheDocument();
    expect(timer()).not.toBeInTheDocument();
    expect(useRunOfShow).toHaveBeenLastCalledWith(null);
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  });

  it("staff follow over realtime and see the running countdown full screen", () => {
    setup({ role: "producer" });
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: true, enabled: true });
    expect(useRunOfShowRealtime).toHaveBeenLastCalledWith("s1", true);
    const root = timer()!;
    expect(root).toHaveTextContent("Moonlight Revue");
    expect(root).toHaveTextContent("20:03:16");
    expect(root).toHaveTextContent("Aerial duet");
    expect(root.querySelector(".text-timer")).toHaveTextContent("2:14");
    expect(root).toHaveTextContent("Next: Act one main block");
  });

  it("a booked artist follows over the polled read", () => {
    setup({ role: "artist" });
    expect(useRunOfShowFollow).toHaveBeenLastCalledWith({ sheetId: "s1", staff: false, enabled: true });
    expect(timer()).toBeInTheDocument();
  });

  it("renders without the app chrome", () => {
    setup();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(timer()!.className).toContain("min-h-dvh");
  });

  it("hides every title when the sheet hides Title", () => {
    setup({ sheet: { ...SHEET, builtin_columns: { title: { visible: false } } } });
    const root = timer()!;
    expect(root).not.toHaveTextContent("Aerial duet");
    expect(root).not.toHaveTextContent("Next:");
    expect(root.querySelector(".text-timer")).toHaveTextContent("2:14");
  });

  it("before the show counts down to the session start in the venue zone", () => {
    setup({ live: liveState({ state: "idle", currentRowId: null, currentStartedAt: null, plannedStartAt: null, lastActivityAt: null }), now: Date.parse("2026-12-16T18:17:20Z") });
    const root = timer()!;
    expect(root).toHaveTextContent("Starts at 19:30");
    expect(root).toHaveTextContent("Walk in music");
    expect(root.querySelector(".text-timer")).toHaveTextContent("12:40");
  });

  it("with no countdown target it shows Not live yet and no countdown (item B)", () => {
    setup({ live: null, now: Date.parse("2026-12-16T20:00:00Z") });
    const root = timer()!;
    expect(root).toHaveTextContent("Not live yet");
    expect(root).toHaveTextContent("Walk in music");
    expect(root.querySelector(".text-timer")).toBeNull();
  });

  it("passes Reconnecting through (item A)", () => {
    setup({ reconnecting: true });
    expect(timer()).toHaveTextContent("Reconnecting");
  });

  it("does not read the editor's live state itself", () => {
    setup();
    expect(useRunOfShowLive).not.toHaveBeenCalled();
  });
});
