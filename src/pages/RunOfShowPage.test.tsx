import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";

vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn(), useEffectiveUserId: () => "user-1" }));
vi.mock("@/hooks/useRunOfShowDate", () => ({ useRunOfShowDate: vi.fn() }));
vi.mock("@/hooks/useMyBookingStatusOnDate", () => ({ useMyBookingStatusOnDate: vi.fn() }));
vi.mock("@/hooks/useRunOfShowAccess", () => ({ useRunOfShowAccess: vi.fn() }));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShow: vi.fn(),
  useRunOfShowArtistNames: vi.fn(),
  useBookedArtistsForDate: vi.fn(),
  useEnsureRunOfShowSheet: vi.fn(),
  // The grid's own mutations are covered in RunOfShowGrid.test.tsx.
  useInsertRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useUpdateRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowRowDuration: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowRowKind: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowCell: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useDeleteRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useReorderRunOfShowRows: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useUpdateRunOfShowColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowColumns: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRowArtists: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/useRunOfShowRealtime", () => ({ useRunOfShowRealtime: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useRunOfShowDate } from "@/hooks/useRunOfShowDate";
import { useMyBookingStatusOnDate } from "@/hooks/useMyBookingStatusOnDate";
import { useRunOfShowAccess } from "@/hooks/useRunOfShowAccess";
import {
  useRunOfShow,
  useRunOfShowArtistNames,
  useBookedArtistsForDate,
  useEnsureRunOfShowSheet,
} from "@/hooks/useRunOfShow";
import { useRunOfShowRealtime } from "@/hooks/useRunOfShowRealtime";
import RunOfShowPage from "./RunOfShowPage";

const DATE = {
  id: "sd-1",
  date: "2026-03-14",
  session_1: "19:30:00",
  session_2: null as string | null,
  session_3: null as string | null,
  duration_minutes: 60,
  venue: "Main Hall",
  show: { program: "Gala Night", sub_program: null },
  city: { id: "c1", name: "Berlin" },
};
const sheet = { id: "s1", columns: [] };
const row = (over: Record<string, unknown>) => ({
  id: "r", kind: "item", title: "Row", duration_seconds: 300, cells: {}, artistIds: [], position: 0, ...over,
});

const ensureMutate = vi.fn();

function setup(opts: {
  date?: unknown;
  sheetData?: unknown;
  access?: { canView: boolean; canEdit: boolean; pending?: boolean };
  role?: "admin" | "producer" | "artist";
  statusLoading?: boolean;
}) {
  const role = opts.role ?? "admin";
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role } as never);
  vi.mocked(useRunOfShowDate).mockReturnValue({
    data: opts.date === undefined ? DATE : opts.date,
    isLoading: false,
    isError: false,
  } as never);
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({ status: null, isLoading: opts.statusLoading ?? false });
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, ...(opts.access ?? { canView: true, canEdit: true }) });
  vi.mocked(useRunOfShow).mockReturnValue({ data: opts.sheetData, isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useEnsureRunOfShowSheet).mockReturnValue({ mutate: ensureMutate, isPending: false } as never);
  return renderWithProviders(
    <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
      <Routes>
        <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const withRows = { sheet, rows: [row({ id: "r1", title: "Opening" }), row({ id: "r2", title: "Act one" })] };

describe("RunOfShowPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("shows the show title, formatted date and venue", () => {
    setup({ sheetData: withRows });
    expect(screen.getByRole("heading", { name: "Gala Night" })).toBeInTheDocument();
    expect(screen.getByText(/Main Hall/)).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
  });

  it("hides the session switch for a single session", () => {
    setup({ sheetData: withRows });
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("switching sessions shifts clock times and leaves rows unchanged", () => {
    vi.resetAllMocks();
    setup({ date: { ...DATE, session_2: "21:00:00" }, sheetData: withRows });
    expect(screen.getByText("19:30")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("tab")[1]);
    expect(screen.getByText("21:00")).toBeInTheDocument();
    expect(screen.queryByText("19:30")).not.toBeInTheDocument();
    expect(screen.getByText("Opening")).toBeInTheDocument();
    expect(screen.getByText("Act one")).toBeInTheDocument();
  });

  it("defaults to the first non-empty session", () => {
    setup({ date: { ...DATE, session_1: null, session_2: "21:00:00", session_3: "22:30:00" }, sheetData: withRows });
    expect(screen.getByText("21:00")).toBeInTheDocument();
  });

  it("counts relative times from 0:00 when the date has no sessions", () => {
    setup({
      date: { ...DATE, session_1: null },
      sheetData: { sheet, rows: [row({ id: "r1", duration_seconds: 330 }), row({ id: "r2", duration_seconds: 600 })] },
    });
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.getAllByText("5:30").length).toBe(2); // first row's length, second row's offset
  });

  it("offers Start blank to an editor and ensures the sheet with the app language", () => {
    setup({ sheetData: null });
    fireEvent.click(screen.getByRole("button", { name: "Start blank" }));
    expect(ensureMutate).toHaveBeenCalledWith({ showDateId: "sd-1", lang: "en" });
    expect(screen.queryByText("Start from an earlier date")).not.toBeInTheDocument();
  });

  it("never ensures a sheet on open", () => {
    setup({ sheetData: null });
    expect(ensureMutate).not.toHaveBeenCalled();
  });

  it("tells a reader the sheet is not ready, with no button", () => {
    setup({ sheetData: null, access: { canView: true, canEdit: false }, role: "producer" });
    expect(screen.getByText(/not ready/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start blank" })).not.toBeInTheDocument();
  });

  it("shows the read only hint to a reader and the artists hint to an editor", () => {
    setup({ sheetData: withRows, access: { canView: true, canEdit: false }, role: "producer" });
    expect(screen.getByText(/read only/i)).toBeInTheDocument();
    expect(screen.queryByText(/can read this sheet/)).not.toBeInTheDocument();
  });

  it("shows the artists hint to an editor", () => {
    setup({ sheetData: withRows });
    expect(screen.getByText(/can read this sheet/)).toBeInTheDocument();
    expect(screen.queryByText(/read only/i)).not.toBeInTheDocument();
  });

  it("shows the not found state when the viewer cannot view", () => {
    setup({ sheetData: withRows, access: { canView: false, canEdit: false }, role: "artist" });
    expect(screen.getByText("This sheet could not be found.")).toBeInTheDocument();
    expect(screen.queryByText("Opening")).not.toBeInTheDocument();
  });

  it("shows the same not found state for a missing date", () => {
    setup({ date: null, sheetData: null, access: { canView: false, canEdit: false } });
    expect(screen.getByText("This sheet could not be found.")).toBeInTheDocument();
  });

  it("enables realtime only when the viewer can view", () => {
    setup({ sheetData: withRows });
    expect(useRunOfShowRealtime).toHaveBeenLastCalledWith("s1", true);
    vi.mocked(useRunOfShowRealtime).mockClear();
    setup({ sheetData: withRows, access: { canView: false, canEdit: false }, role: "artist" });
    expect(useRunOfShowRealtime).toHaveBeenLastCalledWith("s1", false);
  });

  it("shows the loading skeleton, not not found, while the viewer's booking status loads", () => {
    setup({ sheetData: withRows, access: { canView: false, canEdit: false }, role: "artist", statusLoading: true });
    expect(screen.getByTestId("run-of-show-page-loading")).toBeInTheDocument();
    expect(screen.queryByText("This sheet could not be found.")).not.toBeInTheDocument();
  });

  it("fetches nothing until the viewer can view", () => {
    setup({ sheetData: withRows, access: { canView: false, canEdit: false }, role: "artist" });
    expect(useRunOfShow).toHaveBeenCalledWith(null);
    expect(useBookedArtistsForDate).toHaveBeenCalledWith(null);
    vi.mocked(useRunOfShow).mockClear();
    setup({ sheetData: withRows });
    expect(useRunOfShow).toHaveBeenCalledWith("sd-1");
  });
});
