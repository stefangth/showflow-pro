import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { RunOfShowRowWithArtists } from "@/data/runOfShow";
import type { RunOfShowSheet } from "@/types";
import { buildRunOfShowView } from "@/lib/runOfShow/viewModel";
import { RunOfShowGrid } from "./RunOfShowGrid";
import { useRunOfShow } from "@/hooks/useRunOfShow";
import { toast } from "sonner";
import i18n from "@/i18n";

vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
const { client } = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

const sheet = {
  id: "s1",
  show_date_id: "d1",
  columns: [
    { key: "audio", label: "Audio", width: 160, visible: true },
    { key: "light", label: "Light", width: 160, visible: false },
  ],
} as unknown as RunOfShowSheet;

const row = (over: Partial<RunOfShowRowWithArtists>): RunOfShowRowWithArtists =>
  ({
    id: "r",
    sheet_id: "s1",
    kind: "item",
    title: "",
    duration_seconds: 300,
    cells: {},
    position: 0,
    artistIds: [],
    ...over,
  }) as RunOfShowRowWithArtists;

const ROWS = [
  row({ id: "r1", title: "Opening", cells: { audio: "Playback" } }),
  row({ id: "r2", kind: "section", title: "Act two", duration_seconds: null }),
  row({ id: "r3", title: "", duration_seconds: 120 }),
];

function view(rows = ROWS) {
  return buildRunOfShowView({
    rows,
    artistNames: [],
    bookedArtistIds: null,
    anchor: null,
    plannedMinutes: null,
  });
}

let fake: ReturnType<typeof createFakeSupabase>;
function renderGrid(
  opts: {
    rows?: RunOfShowRowWithArtists[];
    columns?: RunOfShowSheet["columns"];
  } = {},
) {
  fake = createFakeSupabase({
    "rpc:insert_run_of_show_row": { data: "new", error: null },
    "rpc:add_run_of_show_column": { data: "col_abcd1234", error: null },
  });
  Object.assign(client, fake);
  const grid = (columns: RunOfShowSheet["columns"]) => (
    <RunOfShowGrid sheet={sheet} view={view(opts.rows)} columns={columns} />
  );
  const result = renderWithProviders(grid(opts.columns ?? sheet.columns));
  return {
    ...result,
    rerenderColumns: (columns: RunOfShowSheet["columns"]) =>
      result.rerender(grid(columns)),
  };
}
const call = (table: string, method?: string) =>
  fake.calls.filter(
    (c) => c.table === table && (method === undefined || c.method === method),
  );
const edit = (label: string, text: string) => {
  fireEvent.click(screen.getByRole("button", { name: label }));
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } });
  fireEvent.keyDown(screen.getByLabelText(label), { key: "Enter" });
};
const openMenu = (n: number) =>
  fireEvent.keyDown(
    screen.getByRole("button", { name: `Actions for row ${n}` }),
    { key: "Enter" },
  );

describe("RunOfShowGrid", () => {
  beforeEach(() => vi.clearAllMocks());

  it("editing a title updates the row title", async () => {
    renderGrid();
    edit("Title, row 1", "Welcome");
    await waitFor(() =>
      expect(call("run_of_show_rows", "update")).toHaveLength(1),
    );
    expect(call("run_of_show_rows", "update")[0].args[0]).toEqual({
      title: "Welcome",
    });
  });

  it("a valid duration saves seconds", async () => {
    renderGrid();
    edit("Length, row 1", "1:30");
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_duration")).toHaveLength(1),
    );
    expect(call("rpc:set_run_of_show_row_duration")[0].args[0]).toEqual({
      p_row: "r1",
      p_duration_seconds: 90,
    });
  });

  it("an invalid duration shows the error and saves nothing", () => {
    renderGrid();
    edit("Length, row 1", "abc");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a length such as 90",
    );
    expect(call("rpc:set_run_of_show_row_duration")).toHaveLength(0);
  });

  it("a cell edit sets exactly that key", async () => {
    renderGrid();
    edit("Audio, row 1", "Live mix");
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_cell")).toHaveLength(1),
    );
    expect(call("rpc:set_run_of_show_cell")[0].args[0]).toEqual({
      p_row: "r1",
      p_key: "audio",
      p_value: "Live mix",
    });
  });

  it("hidden columns are not rendered", () => {
    renderGrid();
    expect(screen.queryByText("Light")).not.toBeInTheDocument();
  });

  it("Add row appends a 300 second item after the last row", async () => {
    renderGrid();
    fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    await waitFor(() =>
      expect(call("rpc:insert_run_of_show_row")).toHaveLength(1),
    );
    expect(call("rpc:insert_run_of_show_row")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_after_row: "r3",
      p_kind: "item",
      p_duration_seconds: 300,
    });
  });

  it("Add row on an empty sheet passes no anchor row", async () => {
    renderGrid({ rows: [] });
    fireEvent.click(screen.getByRole("button", { name: "Add row" }));
    await waitFor(() =>
      expect(call("rpc:insert_run_of_show_row")).toHaveLength(1),
    );
    expect(call("rpc:insert_run_of_show_row")[0].args[0]).toMatchObject({
      p_after_row: null,
    });
  });

  it("disables Add row at the row limit", () => {
    const many = Array.from({ length: 300 }, (_, i) =>
      row({ id: `x${i}`, position: i }),
    );
    renderGrid({ rows: many });
    expect(screen.getByRole("button", { name: "Add row" })).toBeDisabled();
    // 300 rendered rows take several seconds under the CI coverage instrumentation.
  }, 30_000);

  it("the row menu adds a section below the row", async () => {
    renderGrid();
    openMenu(1);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Add section below" }),
    );
    await waitFor(() =>
      expect(call("rpc:insert_run_of_show_row")).toHaveLength(1),
    );
    expect(call("rpc:insert_run_of_show_row")[0].args[0]).toMatchObject({
      p_after_row: "r1",
      p_kind: "section",
      p_duration_seconds: null,
    });
  });

  it("move down sends the swapped id order", async () => {
    renderGrid();
    openMenu(1);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move down" }));
    await waitFor(() =>
      expect(call("rpc:reorder_run_of_show_rows")).toHaveLength(1),
    );
    expect(call("rpc:reorder_run_of_show_rows")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_row_ids: ["r2", "r1", "r3"],
    });
  });

  it("deleting a row with content asks first", async () => {
    renderGrid();
    openMenu(1);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete row" }),
    );
    expect(call("run_of_show_rows", "delete")).toHaveLength(0);
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete row" }));
    await waitFor(() =>
      expect(call("run_of_show_rows", "delete")).toHaveLength(1),
    );
  });

  it("deleting an empty row does not ask", async () => {
    renderGrid();
    openMenu(3);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete row" }),
    );
    await waitFor(() =>
      expect(call("run_of_show_rows", "delete")).toHaveLength(1),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("switching a section to an item uses 300 seconds", async () => {
    renderGrid();
    openMenu(2);
    fireEvent.keyDown(
      await screen.findByRole("menuitem", { name: "Change type" }),
      { key: "ArrowRight" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Item" }));
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_kind")).toHaveLength(1),
    );
    expect(call("rpc:set_run_of_show_row_kind")[0].args[0]).toEqual({
      p_row: "r2",
      p_kind: "item",
      p_duration_seconds: 300,
    });
  });

  it("arrow keys move focus between cells in a column", () => {
    renderGrid();
    const first = screen.getByRole("button", { name: "Title, row 1" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    // row 2 is a section: its title cell is the next one down
    expect(screen.getByRole("button", { name: "Title, row 2" })).toHaveFocus();
  });

  it("a row with only linked artists counts as content and asks before deleting", async () => {
    renderGrid({ rows: [row({ id: "r1", title: "", artistIds: ["a1"] })] });
    openMenu(1);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete row" }),
    );
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(call("run_of_show_rows", "delete")).toHaveLength(0);
  });
});

describe("RunOfShowGrid columns", () => {
  const openCol = (name: string) =>
    fireEvent.keyDown(
      screen.getByRole("button", { name: `Options for column ${name}` }),
      { key: "Enter" },
    );

  it("rename sends only the label for that key", async () => {
    renderGrid();
    openCol("Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    fireEvent.change(await screen.findByLabelText("Column name"), {
      target: { value: "Sound" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "audio",
      p_patch: { label: "Sound" },
    });
  });

  it("hide sets visible false", async () => {
    renderGrid();
    openCol("Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hide" }));
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_column")[0].args[0]).toMatchObject({
      p_key: "audio",
      p_patch: { visible: false },
    });
  });

  it("a hidden column can be shown again from the Columns menu", async () => {
    renderGrid();
    fireEvent.keyDown(screen.getByRole("button", { name: "Columns" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Light" }));
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_column")[0].args[0]).toMatchObject({
      p_key: "light",
      p_patch: { visible: true },
    });
  });

  it("add column sends only the label; the server picks the key", async () => {
    renderGrid();
    fireEvent.keyDown(screen.getByRole("button", { name: "Columns" }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add column" }));
    fireEvent.change(await screen.findByLabelText("Column name"), {
      target: { value: "Pyro" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(call("rpc:add_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:add_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_label: "Pyro",
    });
    expect(call("rpc:set_run_of_show_columns")).toHaveLength(0);
  });

  it("move sends only the key and the direction", async () => {
    renderGrid({
      columns: [
        { key: "audio", label: "Audio", width: 160, visible: true },
        { key: "light", label: "Light", width: 160, visible: false },
        { key: "video", label: "Video", width: 160, visible: true },
      ],
    });
    openCol("Video");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move left" }));
    await waitFor(() =>
      expect(call("rpc:move_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:move_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "video",
      p_dir: -1,
    });
    expect(call("rpc:set_run_of_show_columns")).toHaveLength(0);
  });

  it("remove sends only that key after confirming", async () => {
    renderGrid();
    openCol("Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove column" }));
    await waitFor(() =>
      expect(call("rpc:remove_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:remove_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "audio",
    });
    expect(call("rpc:set_run_of_show_columns")).toHaveLength(0);
  });

  it("resize previews live on the header and commits the width once", async () => {
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    renderGrid();
    const handle = screen.getByRole("separator", {
      name: "Resize column Audio",
    });
    const header = handle.closest('[role="columnheader"]') as HTMLElement;
    expect(header.style.width).toBe("160px");
    fireEvent.pointerDown(handle, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 40, pointerId: 1 });
    expect(header.style.width).toBe("200px");
    expect(call("rpc:update_run_of_show_column")).toHaveLength(0);
    fireEvent.pointerUp(handle, { clientX: 40, pointerId: 1 });
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "audio",
      p_patch: { width: 200 },
    });
    vi.unstubAllGlobals();
  });

  it("the resize override is dropped once the saved width moves off its base", async () => {
    class TestPointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    const { rerenderColumns } = renderGrid();
    const handle = screen.getByRole("separator", {
      name: "Resize column Audio",
    });
    const header = () =>
      screen
        .getByRole("separator", { name: "Resize column Audio" })
        .closest('[role="columnheader"]') as HTMLElement;
    fireEvent.pointerDown(handle, { clientX: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 40, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 40, pointerId: 1 });
    expect(header().style.width).toBe("200px");
    // The saved width arrives.
    rerenderColumns([
      { key: "audio", label: "Audio", width: 200, visible: true },
      { key: "light", label: "Light", width: 160, visible: false },
    ]);
    expect(header().style.width).toBe("200px");
    // Someone sets it back to the old base: the stale 200 override must not return.
    rerenderColumns(sheet.columns);
    expect(header().style.width).toBe("160px");
    vi.unstubAllGlobals();
  });

  it("switching item to note and back to item keeps the duration", async () => {
    const { rerender } = renderGrid();
    openMenu(3);
    fireEvent.keyDown(
      await screen.findByRole("menuitem", { name: "Change type" }),
      { key: "ArrowRight" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Note" }));
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_kind")).toHaveLength(1),
    );
    // the server moved r3 to a note (no duration)
    const asNote = [
      ROWS[0],
      ROWS[1],
      row({ id: "r3", kind: "note", title: "", duration_seconds: null }),
    ];
    rerender(
      <RunOfShowGrid sheet={sheet} view={view(asNote)} columns={sheet.columns} />,
    );
    openMenu(3);
    fireEvent.keyDown(
      await screen.findByRole("menuitem", { name: "Change type" }),
      { key: "ArrowRight" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Item" }));
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_kind")).toHaveLength(2),
    );
    expect(call("rpc:set_run_of_show_row_kind")[1].args[0]).toEqual({
      p_row: "r3",
      p_kind: "item",
      p_duration_seconds: 120,
    });
  });

  describe("a cell edit that is forbidden", () => {
    const forbidden = {
      message: "run_of_show_forbidden",
    } as unknown as Error;
    const sheetRow = (id: string) => ({
      id,
      sheet_id: "s1",
      kind: "item",
      title: "",
      duration_seconds: 300,
      cells: {},
      position: 0,
      run_of_show_row_artists: [],
    });

    function Harness() {
      const { data } = useRunOfShow("d1");
      if (!data) return null;
      return (
        <RunOfShowGrid
          sheet={sheet}
          view={view(data.rows)}
          columns={sheet.columns}
        />
      );
    }
    function setup(serverRows: ReturnType<typeof sheetRow>[]) {
      fake = createFakeSupabase({
        run_of_show_sheets: { data: sheet, error: null },
        run_of_show_rows: { data: [sheetRow("r1"), sheetRow("r9")], error: null },
        "rpc:set_run_of_show_cell": { data: null, error: forbidden },
      });
      Object.assign(client, fake);
      const result = renderWithProviders(<Harness />);
      return { ...result, serverRows };
    }

    it("says the row is gone when the refetched sheet no longer has it", async () => {
      const { queryClient } = setup([]);
      await screen.findByRole("button", { name: "Audio, row 1" });
      // another editor deleted r1 before the edit landed
      Object.assign(client, createFakeSupabase({
        run_of_show_sheets: { data: sheet, error: null },
        run_of_show_rows: { data: [sheetRow("r9")], error: null },
        "rpc:set_run_of_show_cell": { data: null, error: forbidden },
      }));
      edit("Audio, row 1", "Live mix");
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      expect(toast.error).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowGone"));
      expect(queryClient.getQueryData(["run-of-show", "date", "d1"])).toBeTruthy();
    });

    it("keeps the forbidden message when the row is still there", async () => {
      setup([]);
      await screen.findByRole("button", { name: "Audio, row 1" });
      edit("Audio, row 1", "Live mix");
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      expect(toast.error).toHaveBeenCalledWith(i18n.t("runOfShow:errors.forbidden"));
    });
  });
});
