import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { partialMock } from "@/test/castHelpers";
import type { Organization } from "@/data/orgs";
import type { RunOfShowSegment } from "@/data/runOfShow";
import { LibraryPanel, type LibraryAnchor } from "./LibraryPanel";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/hooks/useRunOfShow", () => ({
  useRunOfShowSegments: vi.fn(),
  useInsertRunOfShowSegment: vi.fn(),
}));
import {
  useInsertRunOfShowSegment,
  useRunOfShowSegments,
} from "@/hooks/useRunOfShow";
import { toast } from "sonner";

const seg = (over: Partial<RunOfShowSegment>): RunOfShowSegment => ({
  id: "seg-x",
  name: "Segment",
  rowCount: 2,
  totalSeconds: 600,
  rowTitles: ["A", "B"],
  updatedAt: "2026-12-16T10:00:00Z",
  ...over,
});

const ENCORE = seg({
  id: "seg-1",
  name: "Encore block",
  rowCount: 3,
  totalSeconds: 3725,
  rowTitles: ["Bows", "Encore song", "Confetti"],
});
const WALKIN = seg({
  id: "seg-2",
  name: "Walk in",
  rowCount: 2,
  totalSeconds: 90,
  rowTitles: ["", ""],
});

const insertMutate = vi.fn();
function setSegments(state: {
  data?: RunOfShowSegment[];
  isLoading?: boolean;
  isError?: boolean;
}) {
  vi.mocked(useRunOfShowSegments).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
  } as never);
}

const ANCHOR: LibraryAnchor = { rowId: "r7", title: "Interval", n: 7 };

function renderPanel(
  over: { anchor?: LibraryAnchor | null; rowCount?: number } = {},
) {
  const onClose = vi.fn();
  renderWithProviders(
    <LibraryPanel
      anchor={over.anchor === undefined ? ANCHOR : over.anchor}
      onClose={onClose}
      sheetId="s1"
      rowCount={over.rowCount ?? 10}
    />,
    {
      authOverrides: {
        currentOrg: partialMock<Organization>({ id: "org-1" }),
      },
    },
  );
  return { onClose };
}

describe("LibraryPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useInsertRunOfShowSegment).mockReturnValue({
      mutate: insertMutate,
      isPending: false,
    } as never);
    setSegments({ data: [ENCORE, WALKIN] });
  });

  it("reads the active org and lists tiles with length and row titles", () => {
    renderPanel();
    expect(useRunOfShowSegments).toHaveBeenCalledWith("org-1");
    const tile = screen.getByRole("button", { name: /Encore block/ });
    expect(tile).toHaveTextContent("1:02:05");
    expect(tile).toHaveTextContent("Bows · Encore song · Confetti");
    expect(tile).toHaveAttribute("aria-pressed", "false");
    // Untitled rows: the row count stands in for the titles.
    expect(screen.getByRole("button", { name: /Walk in/ })).toHaveTextContent(
      "2 rows",
    );
  });

  it("search filters by name and by row title, ignoring case", () => {
    renderPanel();
    const search = screen.getByLabelText("Search segments");
    fireEvent.change(search, { target: { value: "CONFETTI" } });
    expect(screen.getByRole("button", { name: /Encore block/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Walk in/ })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "walk" } });
    expect(screen.getByRole("button", { name: /Walk in/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Encore block/ })).not.toBeInTheDocument();
  });

  it("a search with no hit says so and can be cleared", () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText("Search segments"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("No segment matches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("button", { name: /Encore block/ })).toBeInTheDocument();
  });

  it("no segments at all explains how they get here", () => {
    setSegments({ data: [] });
    renderPanel();
    expect(screen.getByText("No segments yet")).toBeInTheDocument();
    expect(
      screen.getByText(/Pick rows in the grid and choose Save as segment/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Search segments")).not.toBeInTheDocument();
  });

  it("shows a skeleton while loading and an alert on error", () => {
    setSegments({ isLoading: true });
    const { unmount } = renderWithProviders(
      <LibraryPanel anchor={ANCHOR} onClose={vi.fn()} sheetId="s1" rowCount={1} />,
      { authOverrides: { currentOrg: partialMock<Organization>({ id: "org-1" }) } },
    );
    expect(screen.getByTestId("library-loading")).toBeInTheDocument();
    unmount();
    setSegments({ isError: true });
    renderPanel();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The library could not be loaded.",
    );
  });

  it("picking a tile offers Insert below the row; insert sends afterRowId, toasts and closes", () => {
    insertMutate.mockImplementation((_args, opts) => opts.onSuccess(3));
    const { onClose } = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /Encore block/ }));
    expect(screen.getByRole("button", { name: /Encore block/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Insert below Interval" }));
    expect(insertMutate).toHaveBeenCalledWith(
      { sheetId: "s1", afterRowId: "r7", segmentId: "seg-1" },
      expect.anything(),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "3 rows added from Encore block.",
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("an untitled anchor row is named by its number", () => {
    renderPanel({ anchor: { rowId: "r2", title: "", n: 2 } });
    fireEvent.click(screen.getByRole("button", { name: /Walk in/ }));
    expect(
      screen.getByRole("button", { name: "Insert below row 2" }),
    ).toBeInTheDocument();
  });

  it("refuses an insert that would pass 300 rows", () => {
    renderPanel({ rowCount: 298 });
    fireEvent.click(screen.getByRole("button", { name: /Encore block/ }));
    const list = screen.getByRole("list");
    const insert = within(list).getByRole("button", {
      name: "Insert below Interval",
    });
    expect(insert).toBeDisabled();
    expect(screen.getByText("This would pass 300 rows.")).toBeInTheDocument();
    fireEvent.click(insert);
    expect(insertMutate).not.toHaveBeenCalled();
  });

  it("a segment that still fits can be inserted near the limit", () => {
    renderPanel({ rowCount: 298 });
    fireEvent.click(screen.getByRole("button", { name: /Walk in/ }));
    expect(
      screen.getByRole("button", { name: "Insert below Interval" }),
    ).toBeEnabled();
  });

  it("renders nothing without an anchor", () => {
    renderPanel({ anchor: null });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
