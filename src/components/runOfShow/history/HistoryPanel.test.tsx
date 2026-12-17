import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import i18n from "@/i18n";
import type { RunOfShowVersion } from "@/data/runOfShow";

vi.mock("@/hooks/useRunOfShow", () => ({ useRunOfShowVersions: vi.fn() }));
import { useRunOfShowVersions } from "@/hooks/useRunOfShow";
import { HistoryPanel } from "./HistoryPanel";

/** A local time today (or `daysAgo` days back) as an ISO string. */
function at(h: number, m: number, daysAgo = 0): string {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo, h, m).toISOString();
}

const version = (over: Partial<RunOfShowVersion>): RunOfShowVersion => ({
  id: "v",
  kind: "session",
  label: null,
  reason: null,
  meta: {},
  summary: null,
  createdAt: at(18, 30),
  lastEditAt: at(18, 42),
  createdByName: null,
  editorNames: [],
  hasAfter: true,
  ...over,
});

const columns = [{ key: "col_light", label: "Light" }];

function setup(state: { data?: RunOfShowVersion[]; isLoading?: boolean; isError?: boolean }, selectedId: string | null = null) {
  vi.mocked(useRunOfShowVersions).mockReturnValue({
    data: state.data,
    isLoading: state.isLoading ?? false,
    isError: state.isError ?? false,
  } as never);
  const onSelect = vi.fn();
  const onSave = vi.fn();
  renderWithProviders(
    <HistoryPanel
      sheetId="sh-1"
      columns={columns}
      refreshKey="2026-12-16T10:00:00Z"
      selectedId={selectedId}
      onSelect={onSelect}
      onSave={onSave}
    />,
  );
  return { onSelect, onSave };
}

describe("HistoryPanel", () => {
  beforeEach(async () => {
    vi.resetAllMocks();
    await i18n.changeLanguage("en");
  });

  it("loads the list for the sheet with the refresh key", () => {
    setup({ data: [] });
    expect(useRunOfShowVersions).toHaveBeenCalledWith("sh-1", "2026-12-16T10:00:00Z");
  });

  it("groups entries under Today and Yesterday", () => {
    setup({
      data: [
        version({ id: "a", editorNames: ["Lena Hoffmann"] }),
        version({ id: "b", editorNames: ["Max Weber"], createdAt: at(9, 0, 1), lastEditAt: at(9, 10, 1) }),
      ],
    });
    const today = screen.getByText("Today").closest("section")!;
    const yesterday = screen.getByText("Yesterday").closest("section")!;
    expect(within(today).getByTestId("history-entry-a")).toBeInTheDocument();
    expect(within(yesterday).getByTestId("history-entry-b")).toBeInTheDocument();
  });

  it("an edits entry names the editor, the time of its last edit and its two biggest changes", () => {
    setup({
      data: [
        version({
          id: "a",
          editorNames: ["Lena Hoffmann"],
          summary: { lengths: 3, cells: { col_light: 5 }, rows_added: 1 },
        }),
      ],
    });
    const entry = screen.getByTestId("history-entry-a");
    expect(entry).toHaveTextContent("Lena Hoffmann · 18:42");
    expect(entry).toHaveTextContent("Edited 5 cells in Light, changed 3 lengths");
    expect(within(entry).getByText("LH")).toBeInTheDocument();
  });

  it("two editors are named, more are counted, a missing name is Someone", () => {
    setup({
      data: [
        version({ id: "two", editorNames: ["Lena", "Max"] }),
        version({ id: "more", editorNames: ["Lena", "Max", null] }),
        version({ id: "anon", editorNames: [null] }),
      ],
    });
    expect(screen.getByTestId("history-entry-two")).toHaveTextContent("Lena and Max · 18:42");
    expect(screen.getByTestId("history-entry-more")).toHaveTextContent("Lena and 2 others · 18:42");
    expect(screen.getByTestId("history-entry-anon")).toHaveTextContent("Someone · 18:42");
    expect(screen.getByTestId("history-entry-anon")).toHaveTextContent("No changes");
  });

  it("a named version shows its label and who saved it when", () => {
    setup({
      data: [version({ id: "n", kind: "named", label: "Final for dress", createdByName: "Max Weber", createdAt: at(17, 5) })],
    });
    const entry = screen.getByTestId("history-entry-n");
    expect(entry).toHaveTextContent("Final for dress");
    expect(entry).toHaveTextContent("Saved by Max Weber · 17:05");
  });

  it("a checkpoint shows its time and why it was taken", () => {
    setup({
      data: [
        version({ id: "c1", kind: "checkpoint", reason: "before_copy", meta: { source_date: "2026-03-14" }, createdAt: at(16, 0) }),
        version({ id: "c2", kind: "checkpoint", reason: "before_clear", createdAt: at(15, 0) }),
        version({ id: "c3", kind: "checkpoint", reason: "before_restore", meta: { at: at(14, 20) }, createdAt: at(15, 30) }),
      ],
    });
    expect(screen.getByTestId("history-entry-c1")).toHaveTextContent("Checkpoint · 16:00");
    expect(screen.getByTestId("history-entry-c1")).toHaveTextContent(/Before Start from Sat, 14\/03\/2026/);
    expect(screen.getByTestId("history-entry-c2")).toHaveTextContent("Before clearing");
    expect(screen.getByTestId("history-entry-c3")).toHaveTextContent("Before restoring the 14:20 version");
  });

  it("selecting an entry hands it to onSelect, and the selected one is pressed", () => {
    const a = version({ id: "a", editorNames: ["Lena"] });
    const b = version({ id: "b", editorNames: ["Max"] });
    const { onSelect } = setup({ data: [a, b] }, "b");
    expect(screen.getByTestId("history-entry-b")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("history-entry-a")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("history-entry-a"));
    expect(onSelect).toHaveBeenCalledWith(a);
  });

  it("Save version calls onSave", () => {
    const { onSave } = setup({ data: [] });
    fireEvent.click(screen.getByRole("button", { name: "Save version" }));
    expect(onSave).toHaveBeenCalled();
  });

  it("says the list is cut at 200 entries, and only then", () => {
    const many = Array.from({ length: 200 }, (_, i) => version({ id: `v${i}`, editorNames: ["Lena"] }));
    setup({ data: many });
    expect(screen.getByTestId("history-capped")).toHaveTextContent("Showing the latest 200");
  });

  it("no capped note under 200 entries", () => {
    setup({ data: [version({ id: "a" })] });
    expect(screen.queryByTestId("history-capped")).not.toBeInTheDocument();
  });

  it("shows a skeleton while loading", () => {
    setup({ isLoading: true });
    expect(screen.getByTestId("history-loading")).toBeInTheDocument();
  });

  it("shows the error alert", () => {
    setup({ isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent("The history could not be loaded. Try again.");
  });

  it("shows the empty state", () => {
    setup({ data: [] });
    expect(screen.getByText("No history yet")).toBeInTheDocument();
    expect(screen.getByText("Edits appear here a moment after you make them.")).toBeInTheDocument();
  });
});
