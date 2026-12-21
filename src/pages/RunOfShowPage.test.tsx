import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";

vi.mock("@/components/minis/PageMini", () => ({
  PageMini: ({ page }: { page: string }) => <div data-testid={`page-mini-${page}`} />,
}));
// Export itself is covered in ExportRunOfShowMenu.test.tsx; here only what it is handed.
vi.mock("@/components/runOfShow/ExportRunOfShowMenu", () => ({
  ExportRunOfShowMenu: ({ view }: { view: { rows: { title?: string | null }[] } }) => (
    <button type="button" data-rows={view.rows.map((r) => r.title).join("|")}>Export</button>
  ),
}));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
vi.mock("@/hooks/useRunOfShowActuals", () => ({
  useRunOfShowActuals: () => ({ runs: [], latest: null, isLoading: false, isError: false }),
}));
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn(), useEffectiveUserId: () => "user-1" }));
vi.mock("@/hooks/useRunOfShowDate", () => ({ useRunOfShowDate: vi.fn() }));
vi.mock("@/hooks/useMyBookingStatusOnDate", () => ({ useMyBookingStatusOnDate: vi.fn() }));
vi.mock("@/hooks/useRunOfShowAccess", () => ({ useRunOfShowAccess: vi.fn() }));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShow: vi.fn(),
  useRunOfShowArtistNames: vi.fn(),
  useBookedArtistsForDate: vi.fn(),
  useEnsureRunOfShowSheet: vi.fn(),
  useRunOfShowCopySources: vi.fn(),
  useRunOfShowSheetDate: vi.fn(),
  useCopyRunOfShow: vi.fn(),
  useRunOfShowTemplates: vi.fn(),
  useCopyRunOfShowFromTemplate: vi.fn(),
  useSaveRunOfShowTemplate: () => ({ mutate: vi.fn(), isPending: false }),
  // The segment library inside the grid is covered by its own tests.
  useRunOfShowSegments: () => ({ data: [], isLoading: false, isError: false }),
  useSaveRunOfShowSegment: () => ({ mutate: vi.fn(), isPending: false }),
  useInsertRunOfShowSegment: () => ({ mutate: vi.fn(), isPending: false }),
  useClearRunOfShow: () => ({ mutate: vi.fn(), isPending: false }),
  // The grid's own mutations are covered in RunOfShowGrid.test.tsx.
  useInsertRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useUpdateRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowRowDuration: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowRowKind: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowRowTimed: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRunOfShowCell: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useDeleteRunOfShowRow: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useReorderRunOfShowRows: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useUpdateRunOfShowColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useUpdateRunOfShowBuiltinColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useAddRunOfShowColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useMoveRunOfShowColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useRemoveRunOfShowColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useSetRowArtists: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useSetRunOfShowLiveNotesColumn: () => ({ mutate: vi.fn(), mutateAsync: vi.fn() }),
  useRunOfShowVersions: vi.fn(),
  useRunOfShowVersionState: vi.fn(),
  useSaveRunOfShowVersion: () => ({ mutate: vi.fn(), isPending: false }),
  useRestoreRunOfShowVersion: vi.fn(),
}));
// Live show calling is covered in RunOfShowPage.live.test.tsx: here the sheet is never live.
vi.mock("@/hooks/useRunOfShowLive", () => ({
  useRunOfShowLive: () => ({
    live: null, offsetMs: 0, isLoading: false, isError: false, log: [], act: vi.fn(), pending: false,
    realtime: { status: null, everSubscribed: false, lastEventAt: 0 },
  }),
  useServerNow: () => Date.now(),
}));
vi.mock("@/hooks/useLiveCallerPresence", () => ({
  useLiveCallerPresence: () => ({ callerOnline: false, absentSeconds: null }),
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
  useRunOfShowCopySources,
  useRunOfShowSheetDate,
  useCopyRunOfShow,
  useRunOfShowTemplates,
  useCopyRunOfShowFromTemplate,
  useRunOfShowVersions,
  useRunOfShowVersionState,
  useRestoreRunOfShowVersion,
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
  myStatus?: string | null;
  sources?: unknown[];
  copiedDate?: string | null;
  copyMutate?: ReturnType<typeof vi.fn>;
  templates?: unknown[];
  templateMutate?: ReturnType<typeof vi.fn>;
  versions?: unknown[];
  versionState?: { data?: unknown; isLoading?: boolean; isError?: boolean };
  restoreMutate?: ReturnType<typeof vi.fn>;
}) {
  const role = opts.role ?? "admin";
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role, currentOrg: { id: "org-1" } } as never);
  vi.mocked(useRunOfShowDate).mockReturnValue({
    data: opts.date === undefined ? DATE : opts.date,
    isLoading: false,
    isError: false,
  } as never);
  vi.mocked(useRunOfShowAccess).mockReturnValue({ pending: false, ...(opts.access ?? { canView: true, canEdit: true }) });
  vi.mocked(useMyBookingStatusOnDate).mockReturnValue({
    status: opts.myStatus ?? null,
    isLoading: opts.statusLoading ?? false,
    artistId: null,
  });
  vi.mocked(useRunOfShow).mockReturnValue({ data: opts.sheetData, isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowArtistNames).mockReturnValue({ data: [] } as never);
  vi.mocked(useBookedArtistsForDate).mockReturnValue({ data: [] } as never);
  vi.mocked(useEnsureRunOfShowSheet).mockReturnValue({ mutate: ensureMutate, isPending: false } as never);
  vi.mocked(useRunOfShowCopySources).mockReturnValue({ data: opts.sources ?? [], isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowSheetDate).mockReturnValue({
    data: opts.copiedDate ? { date: opts.copiedDate } : null,
  } as never);
  vi.mocked(useCopyRunOfShow).mockReturnValue({ mutate: opts.copyMutate ?? vi.fn(), isPending: false } as never);
  vi.mocked(useRunOfShowTemplates).mockReturnValue({ data: opts.templates ?? [], isLoading: false, isError: false } as never);
  vi.mocked(useCopyRunOfShowFromTemplate).mockReturnValue({
    mutate: opts.templateMutate ?? vi.fn(),
    isPending: false,
  } as never);
  vi.mocked(useRunOfShowVersions).mockReturnValue({ data: opts.versions ?? [], isLoading: false, isError: false } as never);
  vi.mocked(useRunOfShowVersionState).mockImplementation(
    (id: string | null) =>
      (id
        ? { data: undefined, isLoading: false, isError: false, ...(opts.versionState ?? {}) }
        : { data: undefined, isLoading: false, isError: false }) as never,
  );
  vi.mocked(useRestoreRunOfShowVersion).mockReturnValue({ mutate: opts.restoreMutate ?? vi.fn(), isPending: false } as never);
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
    // The plan strip and the first row both show the session start.
    expect(screen.getAllByText("19:30")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("tab")[1]);
    expect(screen.getAllByText("21:00")).toHaveLength(2);
    expect(screen.queryByText("19:30")).not.toBeInTheDocument();
    expect(screen.getByText("Opening")).toBeInTheDocument();
    expect(screen.getByText("Act one")).toBeInTheDocument();
  });

  it("defaults to the first non-empty session", () => {
    setup({ date: { ...DATE, session_1: null, session_2: "21:00:00", session_3: "22:30:00" }, sheetData: withRows });
    expect(screen.getAllByText("21:00")).toHaveLength(2);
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
    expect(ensureMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-1", lang: "en" });
    expect(screen.queryByText("Start from an earlier date")).not.toBeInTheDocument();
  });

  it("shows Share in the header to an editor with a sheet, and to no one else", () => {
    const { unmount } = setup({ sheetData: withRows });
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
    unmount();
    const { unmount: u2 } = setup({ sheetData: withRows, access: { canView: true, canEdit: false } });
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    u2();
    setup({ sheetData: null });
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("shows Export to an editor with rows only", () => {
    const { unmount } = setup({ sheetData: withRows });
    expect(screen.getByRole("button", { name: "Export" })).toBeInTheDocument();
    unmount();
    const { unmount: u2 } = setup({ sheetData: withRows, access: { canView: true, canEdit: false } });
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
    u2();
    setup({ sheetData: { sheet, rows: [] } });
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  it("shows the More menu (Clear all rows) to an editor with rows only", () => {
    const { unmount } = setup({ sheetData: withRows });
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
    unmount();
    const { unmount: u2 } = setup({ sheetData: withRows, access: { canView: true, canEdit: false } });
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    u2();
    setup({ sheetData: { sheet, rows: [] } });
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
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

  it("renders the run of show page mini under the compact header row and above the plan", () => {
    setup({ sheetData: withRows });
    const mini = screen.getByTestId("page-mini-runOfShow");
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.compareDocumentPosition(mini) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mini.compareDocumentPosition(screen.getByTestId("plan-card")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The guide opens from an icon button in the header row.
    expect(within(screen.getByTestId("run-of-show-toolbar")).getByRole("button", { name: "Guide" })).toBeInTheDocument();
  });

  it("has no eyebrow above the title: the compact header starts with back, title and date", () => {
    setup({ sheetData: withRows });
    const toolbar = screen.getByTestId("run-of-show-toolbar");
    expect(within(toolbar).getByRole("link", { name: /^Back to/ })).toBeInTheDocument();
    expect(within(toolbar).getByRole("heading", { level: 1 }).className).toContain("text-title");
  });

  it("offers a Focus picker to an editor: All, then the people and department columns", () => {
    setup({ sheetData: withRows });
    const group = screen.getByRole("radiogroup", { name: "Focus" });
    const options = within(group).getAllByRole("radio");
    expect(options[0]).toHaveTextContent("All");
    fireEvent.click(options[options.length - 1]);
    expect(options[options.length - 1]).toHaveAttribute("aria-checked", "true");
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
  it("while access is pending (capabilities loading) shows loading, never the editor", () => {
    setup({ sheetData: withRows, access: { canView: true, canEdit: true, pending: true }, role: "producer" });
    expect(screen.getByTestId("run-of-show-page-loading")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add row" })).not.toBeInTheDocument();
  });

  it("a reader gets the read table with no edit controls", () => {
    setup({ sheetData: withRows, access: { canView: true, canEdit: false }, role: "artist", myStatus: "confirmed" });
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.getByText("Opening")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Title, row/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add row" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Columns" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Drag to reorder/)).not.toBeInTheDocument();
  });

  it("the artist full view follows the sheet's order, names and hidden built-ins", () => {
    setup({
      sheetData: {
        sheet: {
          id: "s1",
          columns: [{ key: "notes", label: "Notes", width: 160, visible: true }],
          builtin_columns: { title: { label: "Act" }, duration: { visible: false } },
          column_order: ["notes", "title", "time", "duration", "artists"],
        },
        rows: [row({ id: "r1", title: "Opening", cells: { notes: "Haze on" } })],
      },
      access: { canView: true, canEdit: false },
      role: "artist",
      myStatus: "confirmed",
    });
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Notes", "Act", "Time"]);
    expect(screen.getByText("Haze on")).toBeInTheDocument();
  });

  it("the read table and the editor grid show the columns in the same order", () => {
    const labels = (role: "columnheader") => screen.getAllByRole(role).map((h) => h.textContent).filter(Boolean);
    setup({ sheetData: withRows });
    const editor = labels("columnheader");
    setup({ sheetData: withRows, access: { canView: true, canEdit: false }, role: "producer" });
    const reader = screen.getByRole("table");
    const readerLabels = Array.from(reader.querySelectorAll("th")).map((h) => h.textContent).filter(Boolean);
    expect(readerLabels).toEqual(editor.slice(0, readerLabels.length));
    expect(readerLabels.slice(0, 3)).toEqual(["Time", "Length", "Title"]);
  });

  describe("start from panel visibility", () => {
    const SOURCE = {
      sheetId: "sh-old", showDateId: "sd-0", date: "2026-01-17", venue: "Main Hall",
      status: "fully_filled", rowCount: 5, suggested: true,
    };

    it("shows for an editor with no sheet", () => {
      setup({ sheetData: null, sources: [SOURCE] });
      expect(screen.getByTestId("start-from-panel")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Use this" })).toBeInTheDocument();
    });

    it("shows for an editor above a sheet with zero rows", () => {
      setup({ sheetData: { sheet, rows: [] }, sources: [SOURCE] });
      expect(screen.getByTestId("start-from-panel")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add row" })).toBeInTheDocument();
    });

    it("is absent when the sheet has rows", () => {
      setup({ sheetData: withRows, sources: [SOURCE] });
      expect(screen.queryByTestId("start-from-panel")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Use this" })).not.toBeInTheDocument();
    });

    it("is absent for a non-editor, who still sees the not ready state", () => {
      setup({ sheetData: null, sources: [SOURCE], access: { canView: true, canEdit: false }, role: "producer" });
      expect(screen.queryByTestId("start-from-panel")).not.toBeInTheDocument();
      expect(screen.getByText(/not ready/i)).toBeInTheDocument();
    });

    it("is absent for a non-editor, who still sees the read table for an empty sheet", () => {
      setup({ sheetData: { sheet, rows: [] }, sources: [SOURCE], access: { canView: true, canEdit: false }, role: "producer" });
      expect(screen.queryByTestId("start-from-panel")).not.toBeInTheDocument();
      expect(screen.getByRole("table")).toBeInTheDocument();
    });
  });

  describe("replace from another date, provenance", () => {
    const SOURCE = {
      sheetId: "sh-old", showDateId: "sd-0", date: "2026-01-17", venue: "Main Hall",
      status: "fully_filled", rowCount: 5, suggested: false,
    };
    const copied = { sheet: { id: "s1", columns: [], copied_from_sheet_id: "sh-old" }, rows: withRows.rows };

    it("offers Replace from another date to an editor with rows, and confirms before copying", async () => {
      const copyMutate = vi.fn();
      setup({ sheetData: withRows, sources: [SOURCE], copyMutate });
      // In the More menu now, not a header button of its own.
      expect(screen.queryByRole("button", { name: "Replace from another date" })).not.toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitem", { name: "Replace from another date" }));
      fireEvent.click(await screen.findByRole("option", { name: /Main Hall/ }));
      expect(copyMutate).not.toHaveBeenCalled();
      expect(screen.getByText("Replace this running order?")).toBeInTheDocument();
      expect(screen.getByText(/All 2 rows of this date/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Replace" }));
      expect(copyMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-1", sourceSheetId: "sh-old", replace: true });
    });

    it("has no Replace for an empty sheet, without sources or for a reader", () => {
      const empty = setup({ sheetData: { sheet, rows: [] }, sources: [SOURCE] });
      expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
      empty.unmount();
      const none = setup({ sheetData: withRows, sources: [] });
      fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
      expect(screen.queryByRole("menuitem", { name: "Replace from another date" })).not.toBeInTheDocument();
      none.unmount();
      setup({ sheetData: withRows, sources: [SOURCE], access: { canView: true, canEdit: false }, role: "producer" });
      expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    });

    it("a copyNotEmpty answer from the panel opens the same confirm instead of toasting", async () => {
      const copyMutate = vi.fn((_a: unknown, o?: { onError?: (e: unknown) => void }) =>
        o?.onError?.({ message: "run_of_show_copy_target_not_empty" }),
      );
      setup({ sheetData: null, sources: [{ ...SOURCE, suggested: true }], copyMutate });
      fireEvent.click(screen.getByRole("button", { name: "Use this" }));
      expect(await screen.findByText("Replace this running order?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Replace" }));
      expect(copyMutate.mock.calls[1][0]).toEqual({ showDateId: "sd-1", sourceSheetId: "sh-old", replace: true });
    });

    it("a copyNotEmpty answer for a template opens the template replace confirm", async () => {
      const TEMPLATE = {
        id: "t-1", name: "Gala evening", description: null, rowCount: 3, totalSeconds: 600,
        columnLabels: [], defaultShowId: null, usedOn: 0, updatedAt: "2026-12-01T10:00:00Z",
      };
      const templateMutate = vi.fn((_a: unknown, o?: { onError?: (e: unknown) => void }) =>
        o?.onError?.({ message: "run_of_show_copy_target_not_empty" }),
      );
      setup({ sheetData: null, templates: [TEMPLATE], templateMutate });
      expect(useRunOfShowTemplates).toHaveBeenCalledWith("org-1");
      fireEvent.click(screen.getByRole("button", { name: "Start from Gala evening" }));
      expect(templateMutate.mock.calls[0][0]).toEqual({ showDateId: "sd-1", templateId: "t-1", replace: false });
      expect(await screen.findByText("Replace the rows with Gala evening?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Replace" }));
      expect(templateMutate.mock.calls[1][0]).toEqual({ showDateId: "sd-1", templateId: "t-1", replace: true });
    });

    it("the More menu offers Save as template with the sheet's summary", () => {
      setup({ sheetData: withRows });
      fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
      fireEvent.click(screen.getByRole("menuitem", { name: "Save as template" }));
      expect(screen.getByTestId("save-template-summary")).toHaveTextContent("2 rows · 10:00 · 0 columns.");
    });

    it("shows Copied from for an editor when the source date resolves", () => {
      setup({ sheetData: copied, copiedDate: "2026-01-17" });
      expect(screen.getByText(/^Copied from .*2026/)).toBeInTheDocument();
      expect(useRunOfShowSheetDate).toHaveBeenCalledWith("sh-old");
    });

    it("shows no Copied from line when the source is gone, or to a reader", () => {
      setup({ sheetData: copied, copiedDate: null });
      expect(screen.queryByText(/Copied from/)).not.toBeInTheDocument();
      setup({ sheetData: copied, copiedDate: "2026-01-17", access: { canView: true, canEdit: false }, role: "producer" });
      expect(screen.queryByText(/Copied from/)).not.toBeInTheDocument();
      expect(useRunOfShowSheetDate).toHaveBeenLastCalledWith(null);
    });
  });

  it("the back link takes staff to the dates list", () => {
    setup({ sheetData: withRows });
    expect(screen.getByRole("link", { name: "Back to dates" })).toHaveAttribute("href", "/dates");
  });

  it("the back link takes an artist to Availability, not the staff dates list", () => {
    setup({ sheetData: withRows, access: { canView: true, canEdit: false }, role: "artist", myStatus: "confirmed" });
    expect(screen.getByRole("link", { name: "Back to availability" })).toHaveAttribute("href", "/availability");
    expect(screen.queryByRole("link", { name: "Back to dates" })).not.toBeInTheDocument();
  });

  it("the not found state sends an artist back to Availability", () => {
    setup({ sheetData: withRows, access: { canView: false, canEdit: false }, role: "artist" });
    expect(screen.getByRole("button", { name: "Back to availability" })).toBeInTheDocument();
    setup({ date: null, sheetData: null, access: { canView: false, canEdit: false }, role: "admin" });
    expect(screen.getByRole("button", { name: "Back to dates" })).toBeInTheDocument();
  });

  describe("history", () => {
    const local = (h: number, m: number) => {
      const d = new Date();
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString();
    };
    const historySheet = { ...withRows, sheet: { ...sheet, updated_at: "2026-12-16T10:00:00Z" } };
    const older = {
      id: "v-old", kind: "session", label: null, reason: null, meta: {}, summary: { lengths: 1 },
      createdAt: local(18, 30), lastEditAt: local(18, 42), createdByName: null,
      editorNames: ["Lena Hoffmann"], hasAfter: true,
    };
    const newest = { ...older, id: "v-new", createdAt: local(19, 0), lastEditAt: local(19, 5), hasAfter: false };
    const snapshotState = {
      snapshot: {
        columns: [],
        builtin_columns: {},
        column_order: [],
        rows: [row({ id: "r9", title: "Old opening", artistIds: ["a1"] })],
      },
      artistNames: [{ id: "a1", name: "Lena Hoffmann" }],
    };
    const openHistory = () => fireEvent.click(screen.getByRole("button", { name: "History" }));

    it("shows History to an editor with a sheet, pressed while open, and to no one else", () => {
      const { unmount } = setup({ sheetData: historySheet });
      const button = screen.getByRole("button", { name: "History" });
      expect(button).toHaveAttribute("aria-pressed", "false");
      openHistory();
      expect(screen.getByRole("button", { name: "History" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByTestId("history-panel")).toBeInTheDocument();
      unmount();
      const { unmount: u2 } = setup({ sheetData: historySheet, access: { canView: true, canEdit: false }, role: "producer" });
      expect(screen.queryByRole("button", { name: "History" })).not.toBeInTheDocument();
      u2();
      setup({ sheetData: null });
      expect(screen.queryByRole("button", { name: "History" })).not.toBeInTheDocument();
    });

    it("sits after Export in the header", () => {
      setup({ sheetData: historySheet });
      const buttons = screen.getAllByRole("button").map((b) => b.textContent);
      expect(buttons).toContain("Export");
      expect(buttons.indexOf("History")).toBeGreaterThan(buttons.indexOf("Export"));
    });

    it("loads the list keyed by the sheet's updated_at", () => {
      setup({ sheetData: historySheet, versions: [older] });
      openHistory();
      expect(useRunOfShowVersions).toHaveBeenLastCalledWith("s1", "2026-12-16T10:00:00Z");
    });

    it("previewing an entry swaps the grid for a read only table of that state, and Back to now swaps back", () => {
      setup({ sheetData: historySheet, versions: [newest, older], versionState: { data: snapshotState } });
      expect(screen.getByRole("grid")).toBeInTheDocument();
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      expect(useRunOfShowVersionState).toHaveBeenLastCalledWith("v-old");
      expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("Viewing the 18:42 version. Read only.");
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();
      expect(screen.getByRole("table")).toBeInTheDocument();
      expect(screen.getByText("Old opening")).toBeInTheDocument();
      expect(screen.queryByText("Opening")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    it("the newest edits entry is the sheet as it is now: no restore, the grid stays", () => {
      setup({ sheetData: historySheet, versions: [newest, older] });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-new"));
      expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("This is the sheet as it is now.");
      expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
      expect(useRunOfShowVersionState).toHaveBeenLastCalledWith(null);
    });

    it("an entry offered as restorable whose state comes back empty reads as the sheet now, not an empty grid", () => {
      setup({ sheetData: historySheet, versions: [older], versionState: { data: null } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("This is the sheet as it is now.");
      expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    it("a sheet change while previewing refetches the list but keeps the preview's rows", () => {
      const view = setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      const edited = {
        sheet: { ...historySheet.sheet, updated_at: "2026-12-16T10:09:00Z" },
        rows: [...withRows.rows, row({ id: "r3", title: "Encore" })],
      };
      vi.mocked(useRunOfShow).mockReturnValue({ data: edited, isLoading: false, isError: false } as never);
      view.rerender(
        <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
          <Routes>
            <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(useRunOfShowVersions).toHaveBeenLastCalledWith("s1", "2026-12-16T10:09:00Z");
      expect(useRunOfShowVersionState).toHaveBeenLastCalledWith("v-old");
      expect(screen.getByText("Old opening")).toBeInTheDocument();
      expect(screen.queryByText("Encore")).not.toBeInTheDocument();
    });

    it("Restore this version confirms, restores that entry and leaves the preview", () => {
      const restoreMutate = vi.fn((_a: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
      setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState }, restoreMutate });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
      expect(screen.getByRole("alertdialog")).toHaveTextContent("Restore the 18:42 version?");
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
      expect(restoreMutate.mock.calls[0][0]).toEqual({ versionId: "v-old" });
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    const rerenderPage = (view: ReturnType<typeof setup>) =>
      view.rerender(
        <MemoryRouter initialEntries={["/run-of-show/sd-1"]}>
          <Routes>
            <Route path="/run-of-show/:showDateId" element={<RunOfShowPage />} />
          </Routes>
        </MemoryRouter>,
      );

    it("the selected entry follows the list: an entry that becomes current loses Restore", () => {
      const view = setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      expect(screen.getByRole("button", { name: "Restore this version" })).toBeInTheDocument();
      vi.mocked(useRunOfShowVersions).mockReturnValue({
        data: [{ ...older, hasAfter: false }], isLoading: false, isError: false,
      } as never);
      rerenderPage(view);
      expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("This is the sheet as it is now.");
      expect(screen.queryByRole("button", { name: "Restore this version" })).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    it("keeps the preview while the list reloads with no data", () => {
      const view = setup({ sheetData: historySheet, versions: [newest, older], versionState: { data: snapshotState } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      vi.mocked(useRunOfShowVersions).mockReturnValue({ data: undefined, isLoading: true, isError: false } as never);
      rerenderPage(view);
      expect(screen.getByTestId("history-preview-banner")).toHaveTextContent("Viewing the 18:42 version. Read only.");
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    });

    it("an entry that leaves the list ends the preview", () => {
      const view = setup({ sheetData: historySheet, versions: [newest, older], versionState: { data: snapshotState } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      vi.mocked(useRunOfShowVersions).mockReturnValue({ data: [newest], isLoading: false, isError: false } as never);
      rerenderPage(view);
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      expect(screen.getByRole("grid")).toBeInTheDocument();
    });

    it("after a restore, focus moves to the History heading", async () => {
      const restoreMutate = vi.fn((_a: unknown, o?: { onSuccess?: () => void }) => o?.onSuccess?.());
      setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState }, restoreMutate });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
      await waitFor(() => expect(screen.getByRole("heading", { name: "History" })).toHaveFocus());
    });

    it("when the version turns out to be current, focus moves to the History heading", async () => {
      const restoreMutate = vi.fn((_a: unknown, o?: { onError?: (e: unknown) => void }) =>
        o?.onError?.({ message: "run_of_show_version_is_current" }),
      );
      setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState }, restoreMutate });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
      fireEvent.click(screen.getByRole("button", { name: "Restore" }));
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole("heading", { name: "History" })).toHaveFocus());
    });

    it("while previewing, the header hides More (with Replace from), and Export exports the preview", () => {
      const sources = [{
        sheetId: "sh-old", showDateId: "sd-0", date: "2026-01-17", venue: "Main Hall",
        status: "fully_filled", rowCount: 5, suggested: false,
      }];
      setup({ sheetData: historySheet, versions: [newest, older], versionState: { data: snapshotState }, sources });
      expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      // Replace from lives in More, which steps aside.
      expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Export" })).toHaveAttribute("data-rows", "Old opening");
      fireEvent.click(screen.getByRole("button", { name: "Back to now" }));
      expect(screen.getByRole("button", { name: "Export" })).toHaveAttribute("data-rows", "Opening|Act one");
      expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
    });

    it("the newest entry (the sheet as it is now) keeps the header's editing actions", () => {
      setup({ sheetData: historySheet, versions: [newest, older] });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-new"));
      expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
    });

    it("closing History clears the selection", () => {
      setup({ sheetData: historySheet, versions: [older], versionState: { data: snapshotState } });
      openHistory();
      fireEvent.click(screen.getByTestId("history-entry-v-old"));
      openHistory();
      expect(screen.queryByTestId("history-panel")).not.toBeInTheDocument();
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      openHistory();
      expect(screen.queryByTestId("history-preview-banner")).not.toBeInTheDocument();
      expect(screen.getByTestId("history-entry-v-old")).toHaveAttribute("aria-pressed", "false");
    });

    it("Save version opens the name dialog", () => {
      setup({ sheetData: historySheet });
      openHistory();
      fireEvent.click(screen.getByRole("button", { name: "Save version" }));
      expect(screen.getByRole("dialog")).toHaveTextContent("Save version");
      expect(screen.getByLabelText("Name")).toBeInTheDocument();
    });
  });
});
