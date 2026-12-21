import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { RunOfShowRowWithArtists } from "@/data/runOfShow";
import type { RunOfShowSheet } from "@/types";
import { buildRunOfShowView } from "@/lib/runOfShow/viewModel";
import { TONES } from "@/components/ui/tones";
import type { RowLiveStatus } from "@/lib/runOfShow/live";
import { RunOfShowGrid } from "./RunOfShowGrid";
import { partialMock } from "@/test/castHelpers";
import type { Organization } from "@/data/orgs";

type GridLive = NonNullable<React.ComponentProps<typeof RunOfShowGrid>["live"]>;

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

function view(rows = ROWS, anchor: string | null = null) {
  return buildRunOfShowView({
    rows,
    artistNames: [{ artist_id: "a1", name: "Ada" }],
    bookedArtistIds: null,
    anchor,
    plannedMinutes: null,
  });
}

let fake: ReturnType<typeof createFakeSupabase>;
function renderGrid(
  opts: {
    rows?: RunOfShowRowWithArtists[];
    columns?: RunOfShowSheet["columns"];
    builtin?: unknown;
    order?: unknown;
    live?: GridLive;
    liveNotes?: string | null;
    /** Mounts the auth context (the library panel reads the active org). */
    orgId?: string;
    focusKey?: string | null;
    anchor?: string | null;
    problemTones?: ReadonlyMap<string, "risk" | "waiting">;
  } = {},
) {
  fake = createFakeSupabase({
    "rpc:insert_run_of_show_row": { data: "new", error: null },
    "rpc:add_run_of_show_column": { data: "col_abcd1234", error: null },
    "rpc:set_run_of_show_live_notes_column": { data: null, error: null },
    "rpc:save_run_of_show_segment": { data: "seg-1", error: null },
    run_of_show_segments: { data: [], error: null },
  });
  Object.assign(client, fake);
  const s = {
    ...sheet,
    builtin_columns: opts.builtin ?? {},
    column_order: opts.order ?? [],
    live_notes_column: opts.liveNotes ?? null,
  };
  const grid = (columns: RunOfShowSheet["columns"]) => (
    <RunOfShowGrid
      sheet={s}
      view={view(opts.rows, opts.anchor ?? null)}
      columns={columns}
      live={opts.live}
      focusKey={opts.focusKey}
      problemTones={opts.problemTones}
    />
  );
  const result = renderWithProviders(
    grid(opts.columns ?? sheet.columns),
    opts.orgId
      ? {
          authOverrides: {
            currentOrg: partialMock<Organization>({ id: opts.orgId }),
          },
        }
      : undefined,
  );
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

  it("pins Time, Length and Title, with the row handle, while the grid scrolls sideways", () => {
    renderGrid();
    const pinned = screen
      .getAllByRole("columnheader")
      .filter((h) => h.dataset.pinned === "true")
      .map((h) => h.textContent?.replace(/\s+/g, " ").trim());
    expect(pinned).toHaveLength(3);
    expect(pinned[0]).toMatch(/^Time/);
    expect(pinned[1]).toMatch(/^Length/);
    expect(pinned[2]).toMatch(/^Title/);
    const title = screen.getAllByRole("columnheader").find((h) => h.textContent?.startsWith("Title")) as HTMLElement;
    expect(title).toHaveClass("md:sticky");
    // Time (80) and Length (96) after the handle gutter (56).
    expect(title.style.left).toBe("232px");
    const firstRow = screen.getAllByRole("row")[1];
    const cells = within(firstRow).getAllByRole("gridcell");
    expect(cells[0]).toHaveClass("md:sticky");
    expect(cells.filter((c) => c.dataset.pinned === "true")).toHaveLength(3);
  });

  it("shows a header's column menu arrow on hover or focus only, over the label", () => {
    renderGrid();
    const trigger = screen.getByRole("button", { name: "Options for column Time" });
    const wrapper = trigger.closest("[data-column-menu]") as HTMLElement;
    expect(wrapper).toHaveClass("absolute", "opacity-0", "group-hover/col:opacity-100", "focus-within:opacity-100");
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

  it("an item row offers Leave out of timing and sends timed false", async () => {
    renderGrid();
    openMenu(1);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Leave out of timing" }),
    );
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_timed")).toHaveLength(1),
    );
    expect(call("rpc:set_run_of_show_row_timed")[0].args[0]).toEqual({
      p_row: "r1",
      p_timed: false,
    });
  });

  it("a left out row offers Count in timing and sends timed true", async () => {
    renderGrid({
      rows: [row({ id: "r1", title: "Walk in", timed: false }), ROWS[2]],
    });
    openMenu(1);
    expect(
      await screen.findByRole("menuitem", { name: "Count in timing" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("menuitem", { name: "Leave out of timing" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Count in timing" }));
    await waitFor(() =>
      expect(call("rpc:set_run_of_show_row_timed")).toHaveLength(1),
    );
    expect(call("rpc:set_run_of_show_row_timed")[0].args[0]).toEqual({
      p_row: "r1",
      p_timed: true,
    });
  });

  it("sections and notes have no timing item in the row menu", async () => {
    renderGrid({
      rows: [
        ROWS[1],
        row({ id: "n1", kind: "note", title: "Hold", duration_seconds: null }),
      ],
    });
    openMenu(1);
    await screen.findByRole("menuitem", { name: "Move down" });
    expect(
      screen.queryByRole("menuitem", { name: /timing/ }),
    ).not.toBeInTheDocument();
  });

  it("a left out row shows the Not timed pill and does not push the next row", () => {
    renderGrid({
      rows: [
        row({ id: "r1", title: "Walk in", duration_seconds: 1800, timed: false }),
        row({ id: "r2", title: "Opening", duration_seconds: 720 }),
      ],
    });
    const rows = screen.getAllByRole("row");
    // rows[0] is the header.
    expect(within(rows[1]).getByText("Not timed")).toBeInTheDocument();
    expect(within(rows[2]).queryByText("Not timed")).not.toBeInTheDocument();
    expect(within(rows[2]).getByText("0:00")).toBeInTheDocument();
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

  it("Show while calling picks the column through the setter RPC", async () => {
    renderGrid();
    openCol("Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show while calling" }));
    await waitFor(() => expect(call("rpc:set_run_of_show_live_notes_column")).toHaveLength(1));
    expect(call("rpc:set_run_of_show_live_notes_column")[0].args[0]).toEqual({ p_sheet: "s1", p_key: "audio" });
  });

  it("the picked column stops showing with a null key", async () => {
    renderGrid({ liveNotes: "audio" });
    openCol("Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: /Stop showing while calling/ }));
    await waitFor(() => expect(call("rpc:set_run_of_show_live_notes_column")).toHaveLength(1));
    expect(call("rpc:set_run_of_show_live_notes_column")[0].args[0]).toEqual({ p_sheet: "s1", p_key: null });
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
    fireEvent.keyDown(screen.getByRole("button", { name: /^Columns/ }), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Unhide Light" }));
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
    fireEvent.keyDown(screen.getByRole("button", { name: /^Columns/ }), {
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
    expect(call("rpc:set_run_of_show_row_kind")[0].args[0]).toEqual({
      p_row: "r3",
      p_kind: "note",
      p_duration_seconds: null,
    });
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
});

describe("RunOfShowGrid built-in columns", () => {
  const openCol = (name: string) =>
    fireEvent.keyDown(
      screen.getByRole("button", { name: `Options for column ${name}` }),
      { key: "Enter" },
    );
  const headerLabels = () =>
    screen
      .getAllByRole("columnheader")
      .map((h) => h.textContent ?? "")
      .filter((text) => text !== "");
  const AUDIO_FIRST = ["audio", "time", "duration", "title", "artists"];

  it("header follows column_order with a department column first", () => {
    renderGrid({ order: AUDIO_FIRST });
    expect(headerLabels()).toEqual(["Audio", "Time", "Length", "Title", "Artists"]);
  });

  it("drag handle still first with a department column first", () => {
    renderGrid({ order: AUDIO_FIRST });
    const first = screen.getAllByRole("row")[1];
    const cells = within(first).getAllByRole("gridcell");
    expect(
      within(cells[0]).getByRole("button", { name: "Drag to reorder row 1" }),
    ).toBeInTheDocument();
    expect(within(cells[1]).getByRole("button", { name: "Audio, row 1" })).toBeInTheDocument();
  });

  it("renamed built-in label in header and aria labels", () => {
    renderGrid({ builtin: { title: { label: "Act" }, duration: { label: "Duration" } } });
    expect(headerLabels()).toEqual(["Time", "Duration", "Act", "Artists", "Audio"]);
    expect(screen.getByRole("button", { name: "Act, row 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Duration, row 1" })).toBeInTheDocument();
    // Section bands use the Title column's name too.
    expect(screen.getByRole("button", { name: "Act, row 2" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Options for column Act" }),
    ).toBeInTheDocument();
  });

  it("rename and reset a built-in send builtin patches", async () => {
    renderGrid({ builtin: { title: { label: "Act" } } });
    openCol("Act");
    fireEvent.click(
      await screen.findByRole("menuitem", { name: /Reset to default name/ }),
    );
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_builtin_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_builtin_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "title",
      p_patch: { label: null },
    });
    openCol("Act");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    fireEvent.change(await screen.findByLabelText("Column name"), {
      target: { value: "Cue" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_builtin_column")).toHaveLength(2),
    );
    expect(call("rpc:update_run_of_show_builtin_column")[1].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "title",
      p_patch: { label: "Cue" },
    });
    expect(call("rpc:update_run_of_show_column")).toHaveLength(0);
  });

  it("moving a built-in sends its key; Move left is disabled at the display start", async () => {
    renderGrid();
    openCol("Time");
    expect(
      await screen.findByRole("menuitem", { name: "Move left" }),
    ).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Move right" }));
    await waitFor(() =>
      expect(call("rpc:move_run_of_show_column")).toHaveLength(1),
    );
    expect(call("rpc:move_run_of_show_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "time",
      p_dir: 1,
    });
  });

  it("Hide disabled with tooltip on the last visible column", async () => {
    renderGrid({
      builtin: {
        time: { visible: false },
        duration: { visible: false },
      },
      columns: [{ key: "audio", label: "Audio", width: 160, visible: false }],
    });
    openCol("Title");
    const hide = await screen.findByRole("menuitem", { name: "Hide" });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    expect(hide).toHaveAccessibleDescription(
      "At least one column has to stay visible.",
    );
  });

  it("hidden built-in listed under Hidden columns with built in hint; button says 2 hidden", async () => {
    renderGrid({ builtin: { time: { visible: false } } });
    expect(headerLabels()).not.toContain("Time");
    const trigger = screen.getByRole("button", { name: /Columns/ });
    expect(trigger).toHaveTextContent("2 hidden");
    fireEvent.keyDown(trigger, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: /Unhide Time/ });
    expect(item).toHaveTextContent("built in");
    fireEvent.click(item);
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_builtin_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_builtin_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "time",
      p_patch: { visible: true },
    });
  });

  it("resize title commits a builtin patch", async () => {
    renderGrid();
    const handle = screen.getByRole("separator", {
      name: "Resize column Title",
    });
    const header = handle.closest('[role="columnheader"]') as HTMLElement;
    expect(header.style.width).toBe("288px");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    await waitFor(() =>
      expect(call("rpc:update_run_of_show_builtin_column")).toHaveLength(1),
    );
    expect(call("rpc:update_run_of_show_builtin_column")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_key: "title",
      p_patch: { width: 304 },
    });
    expect(header.style.width).toBe("304px");
  });

  it("Tab across a department column placed first", () => {
    renderGrid({ order: AUDIO_FIRST });
    const audio = screen.getByRole("button", { name: "Audio, row 1" });
    audio.focus();
    fireEvent.keyDown(audio, { key: "Tab" });
    expect(screen.getByRole("button", { name: "Length, row 1" })).toHaveFocus();
  });

  it("Tab skips hidden Length", () => {
    renderGrid({ builtin: { duration: { visible: false } } });
    expect(
      screen.queryByRole("button", { name: "Length, row 1" }),
    ).not.toBeInTheDocument();
    const audio = screen.getByRole("button", { name: "Audio, row 1" });
    audio.focus();
    fireEvent.keyDown(audio, { key: "Tab", shiftKey: true });
    expect(screen.getByRole("button", { name: "Title, row 1" })).toHaveFocus();
  });

  it("ArrowDown into a band with Title hidden", () => {
    renderGrid({ builtin: { title: { visible: false } } });
    expect(headerLabels()).not.toContain("Title");
    expect(
      screen.queryByRole("button", { name: "Title, row 1" }),
    ).not.toBeInTheDocument();
    const length = screen.getByRole("button", { name: "Length, row 1" });
    length.focus();
    fireEvent.keyDown(length, { key: "ArrowDown" });
    // The section band still shows its title, as a full-width band.
    const band = screen.getByRole("button", { name: "Title, row 2" });
    expect(band).toHaveFocus();
    expect(band).toHaveTextContent("Act two");
  });

  it("an untimed row keeps the Not timed pill with a department column first", () => {
    renderGrid({
      order: AUDIO_FIRST,
      rows: [row({ id: "r1", title: "Walk in", timed: false })],
    });
    expect(screen.getByText("Not timed")).toBeInTheDocument();
  });
});

describe("RunOfShowGrid live row states", () => {
  beforeEach(() => vi.clearAllMocks());

  const LIVE_ROWS = [
    row({ id: "walk", title: "Walk in music", duration_seconds: 900 }),
    row({ id: "open", title: "Opening number", duration_seconds: 510 }),
    row({ id: "act", kind: "section", title: "Act one", duration_seconds: null }),
    row({ id: "duet", title: "Aerial duet", duration_seconds: 270 }),
    row({ id: "loose", title: "Loose end", duration_seconds: 300, timed: false }),
    row({ id: "hold", kind: "note", title: "Hold", duration_seconds: null }),
    row({ id: "main", title: "Main block", duration_seconds: 2700 }),
    row({ id: "finale", title: "Finale", duration_seconds: 260 }),
  ];
  const LIVE: GridLive = {
    statuses: new Map<string, RowLiveStatus>([
      ["walk", "done"],
      ["open", "done"],
      ["act", "passive"],
      ["duet", "current"],
      ["loose", "passive"],
      ["hold", "passive"],
      ["main", "next"],
      ["finale", "upcoming"],
    ]),
    progress: 0.5,
    actual: new Map([
      ["walk", 940],
      ["open", 495],
      ["duet", 135],
    ]),
  };
  // rows[0] is the header.
  const gridRow = (n: number) => screen.getAllByRole("row")[n];
  // The one element whose whole text is `text` (a sentence with a Metric inside it).
  const exact = (container: HTMLElement, text: string) =>
    within(container).getByText(
      (_, el) =>
        el?.textContent === text &&
        !Array.from(el.children).some((c) => c.textContent === text),
    );

  it("done rows are marked, muted and show the actual length and the difference on one line", () => {
    renderGrid({ rows: LIVE_ROWS, live: LIVE });
    const walk = gridRow(1);
    expect(walk).toHaveAttribute("data-live", "done");
    expect(walk.className).toContain("text-muted-foreground");
    expect(walk).toHaveTextContent("15:40 · 0:40 over");
    expect(exact(walk, "0:40 over").className).toContain(
      TONES.waiting.fg,
    );
    expect(exact(walk, "15:40 · 0:40 over").className).toContain("truncate");
    expect(exact(walk, "15:40 · 0:40 over")).toHaveAttribute("title", "15:40 · 0:40 over");
    const open = gridRow(2);
    expect(open).toHaveAttribute("data-live", "done");
    expect(open).toHaveTextContent("8:15 · 0:15 early");
    // Early is muted, not celebrated: only an overrun gets a colour.
    expect(exact(open, "0:15 early").className).toContain("text-muted-foreground");
    expect(exact(open, "0:15 early").className).not.toContain(TONES.confirmed.fg);
  });

  it("the current row has a Now chip and a fill as wide as the progress", () => {
    renderGrid({ rows: LIVE_ROWS, live: LIVE });
    const duet = gridRow(4);
    expect(duet).toHaveAttribute("data-live", "current");
    expect(within(duet).getByText("Now")).toBeInTheDocument();
    const fill = duet.querySelector("[data-live-fill]") as HTMLElement;
    expect(fill).not.toBeNull();
    expect(fill.style.width).toBe("50%");
    expect(fill.className).toContain("pointer-events-none");
    expect(fill.className).toContain("absolute");
    expect(fill).toHaveAttribute("aria-hidden", "true");
    // The current row shows no actual-length line yet.
    expect(duet).not.toHaveTextContent("2:15");
  });

  it("the next callable row has an Up next chip", () => {
    renderGrid({ rows: LIVE_ROWS, live: LIVE });
    const main = gridRow(7);
    expect(main).toHaveAttribute("data-live", "next");
    expect(within(main).getByText("Up next")).toBeInTheDocument();
    expect(screen.getAllByText("Up next")).toHaveLength(1);
    expect(screen.getAllByText("Now")).toHaveLength(1);
  });

  it("sections, notes, untimed and upcoming rows show no chip and no fill", () => {
    renderGrid({ rows: LIVE_ROWS, live: LIVE });
    for (const n of [3, 5, 6, 8]) {
      const r = gridRow(n);
      expect(within(r).queryByText("Now")).not.toBeInTheDocument();
      expect(within(r).queryByText("Up next")).not.toBeInTheDocument();
      expect(r.querySelector("[data-live-fill]")).toBeNull();
    }
  });

  it("an untimed or section row never gets a chip, even if a status says so", () => {
    renderGrid({
      rows: LIVE_ROWS,
      live: {
        ...LIVE,
        statuses: new Map<string, RowLiveStatus>([
          ["loose", "current"],
          ["act", "next"],
          ["hold", "done"],
        ]),
        actual: new Map([["hold", 60]]),
      },
    });
    expect(screen.queryByText("Now")).not.toBeInTheDocument();
    expect(screen.queryByText("Up next")).not.toBeInTheDocument();
    expect(document.querySelector("[data-live-fill]")).toBeNull();
    expect(gridRow(6)).not.toHaveTextContent("1:00");
  });

  it("the current row sets its title larger and says how long is left, or how far over", () => {
    const { unmount } = renderGrid({ rows: LIVE_ROWS, live: { ...LIVE, remaining: 135 } });
    const duet = gridRow(4);
    expect(within(duet).getByRole("button", { name: "Title, row 4" }).className).toContain("text-body");
    expect(exact(duet, "2:15 left")).toBeInTheDocument();
    expect(within(duet).getByRole("button", { name: "Title, row 4" }).className).toContain("font-semibold");
    expect(within(gridRow(7)).getByRole("button", { name: "Title, row 7" }).className).not.toContain("font-semibold");
    unmount();
    renderGrid({ rows: LIVE_ROWS, live: { ...LIVE, remaining: -12 } });
    expect(exact(gridRow(4), "0:12 over").className).toContain(TONES.risk.fg);
  });

  it("only the current row gets the follow ref", () => {
    const currentRef = vi.fn();
    renderGrid({ rows: LIVE_ROWS, live: { ...LIVE, currentRef } });
    const attached = currentRef.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(attached).toHaveLength(1);
    expect(attached[0]).toHaveAttribute("data-live", "current");
  });

  it("editing a cell in the current row still works", async () => {
    renderGrid({ rows: LIVE_ROWS, live: LIVE });
    edit("Title, row 4", "Aerial trio");
    await waitFor(() =>
      expect(call("run_of_show_rows", "update")).toHaveLength(1),
    );
    expect(call("run_of_show_rows", "update")[0].args[0]).toEqual({
      title: "Aerial trio",
    });
  });

  it("without live the rows carry no live marks", () => {
    renderGrid({ rows: LIVE_ROWS });
    for (const r of screen.getAllByRole("row")) {
      expect(r).not.toHaveAttribute("data-live");
    }
    expect(document.querySelector("[data-live-fill]")).toBeNull();
    expect(screen.queryByText("Now")).not.toBeInTheDocument();
    expect(screen.queryByText("Up next")).not.toBeInTheDocument();
  });
});

describe("RunOfShowGrid picking rows for a segment", () => {
  beforeEach(() => vi.clearAllMocks());
  const pick = (name: string, shift = false) =>
    fireEvent.click(screen.getByRole("checkbox", { name }), { shiftKey: shift });
  const bar = () => screen.queryByRole("region", { name: "Save as segment" });

  it("labels each checkbox by title, or by row number when untitled", () => {
    renderGrid();
    expect(screen.getByRole("checkbox", { name: "Pick Opening" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Pick row 3" })).toBeInTheDocument();
    expect(bar()).not.toBeInTheDocument();
  });

  it("picking rows shows the bar with the count and the timed length", () => {
    renderGrid();
    pick("Pick Opening");
    expect(bar()).toHaveTextContent("1 row picked · 5:00");
    pick("Pick row 3");
    expect(bar()).toHaveTextContent("2 rows picked · 7:00");
    expect(screen.getByRole("checkbox", { name: "Pick Opening" })).toBeChecked();
  });

  it("Shift picks the range, Escape clears it", () => {
    renderGrid();
    pick("Pick Opening");
    pick("Pick row 3", true);
    expect(bar()).toHaveTextContent("3 rows picked");
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "Pick Act two" }), {
      key: "Escape",
    });
    expect(bar()).not.toBeInTheDocument();
  });

  it("Clear unpicks every row", () => {
    renderGrid();
    pick("Pick Opening");
    fireEvent.click(within(bar()!).getByRole("button", { name: "Clear" }));
    expect(bar()).not.toBeInTheDocument();
  });

  it("dragging is paused while rows are picked", () => {
    renderGrid();
    const handle = screen.getByRole("button", { name: "Drag to reorder row 2" });
    expect(handle).toBeEnabled();
    pick("Pick Opening");
    expect(handle).toBeDisabled();
  });

  it("past 30 picked rows the save is disabled and the bar says why", () => {
    const many = Array.from({ length: 31 }, (_, i) =>
      row({ id: `x${i}`, title: `Cue ${i}`, position: i }),
    );
    renderGrid({ rows: many });
    pick("Pick Cue 0");
    pick("Pick Cue 30", true);
    expect(bar()).toHaveTextContent("31 rows picked");
    expect(
      within(bar()!).getByRole("button", { name: "Save as segment" }),
    ).toBeDisabled();
    expect(bar()).toHaveTextContent("A segment holds up to 30 rows.");
  }, 30_000);

  it("Save as segment sends the picked ids in sheet order and clears on success", async () => {
    const { toast } = await import("sonner");
    renderGrid();
    pick("Pick row 3");
    pick("Pick Opening");
    fireEvent.click(within(bar()!).getByRole("button", { name: "Save as segment" }));
    const dialog = await screen.findByRole("dialog");
    const preview = within(dialog).getByRole("list", { name: "Rows in this segment" });
    expect(
      within(preview).getAllByRole("listitem").map((li) => li.textContent),
    ).toEqual(["5:00Opening", "2:00Row 3"]);
    const save = within(dialog).getByRole("button", { name: "Save segment" });
    expect(save).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Name"), {
      target: { value: "  Encore block " },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(call("rpc:save_run_of_show_segment")).toHaveLength(1),
    );
    expect(call("rpc:save_run_of_show_segment")[0].args[0]).toEqual({
      p_sheet: "s1",
      p_row_ids: ["r1", "r3"],
      p_name: "Encore block",
    });
    await waitFor(() => expect(bar()).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Segment saved.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a row inserted from the library shows the From library tag", () => {
    renderGrid({
      rows: [
        row({ id: "r1", title: "Opening", sourceSegmentId: "seg-1" }),
        row({ id: "r2", title: "Plain" }),
      ],
    });
    expect(screen.getAllByText("From library")).toHaveLength(1);
  });

  it("the row menu opens the library below that row", async () => {
    renderGrid({ orgId: "org-1" });
    openMenu(1);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "From the library" }),
    );
    const panel = await screen.findByRole("dialog");
    expect(within(panel).getByText("Library")).toBeInTheDocument();
    expect(await within(panel).findByText("No segments yet")).toBeInTheDocument();
  });
});

describe("RunOfShowGrid scan", () => {
  beforeEach(() => vi.clearAllMocks());

  const COLS: RunOfShowSheet["columns"] = [
    { key: "audio", label: "Audio", width: 160, visible: true },
    { key: "video", label: "Video", width: 160, visible: true },
  ];
  const SCAN_ROWS = [
    row({ id: "s0", kind: "section", title: "Pregame", duration_seconds: null }),
    row({ id: "a", title: "Doors", duration_seconds: 900, cells: { audio: "Playlist" } }),
    row({ id: "b", title: "Anthem", duration_seconds: 180, cells: { video: "Flag" }, artistIds: ["a1"] }),
    row({ id: "n", kind: "note", title: "Timeouts on the board", duration_seconds: null }),
    row({ id: "s1", kind: "section", title: "Game", duration_seconds: null }),
    row({ id: "c", title: "First half", duration_seconds: 2400 }),
  ];
  const headerLabels = () =>
    screen.getAllByRole("columnheader").map((h) => h.textContent).filter(Boolean);
  const gridRow = (n: number) => screen.getAllByRole("row")[n];

  it("heads each section with its spine swatch and its span", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS, anchor: "19:30" });
    const pregame = gridRow(1);
    expect(pregame.querySelector("[data-section-swatch]")?.className).toContain("bg-accent-300");
    expect(pregame.querySelector("[data-section-span]")).toHaveTextContent("19:30 to 19:48 · 18:00");
    expect(gridRow(5).querySelector("[data-section-swatch]")?.className).toContain("bg-accent-500");
    expect(gridRow(5).querySelector("[data-section-span]")).toHaveTextContent("19:48 to 20:28 · 40:00");
  });

  it("puts a note under the Title column with a note mark", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    const note = gridRow(4);
    expect(within(note).getByRole("img", { name: "Note" })).toBeInTheDocument();
    // Time 80 + Length 96 before Title.
    expect((note.querySelector("[role=img]")?.parentElement as HTMLElement).style.paddingLeft).toBe("176px");
  });

  it("draws a length bar against the longest item, at least 6 percent wide", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    const bar = (n: number) =>
      (gridRow(n).querySelector("[data-length-bar] > span") as HTMLElement).style.width;
    expect(bar(2)).toBe("37.5%");
    expect(bar(3)).toBe("7.5%");
    expect(bar(6)).toBe("100%");
  });

  it("sets time and title in the foreground and department cells muted", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    const doors = gridRow(2);
    expect(within(doors).getByRole("button", { name: "Title, row 2" }).className).toContain("font-medium");
    expect(within(doors).getByText("0:00").className).toContain("font-semibold");
    expect(within(doors).getByRole("button", { name: "Audio, row 2" }).className).toContain("text-muted-foreground");
  });

  it("Focus moves the column after Title on screen only, washes it and fades empty rows", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS, focusKey: "video" });
    expect(headerLabels()).toEqual(["Time", "Length", "Title", "Video", "Artists", "Audio"]);
    const head = screen.getAllByRole("columnheader").find((h) => h.textContent === "Video")!;
    expect(head).toHaveAttribute("data-focus", "true");
    expect(head.className).toContain("bg-accent-tint");
    expect(gridRow(2).className).toContain("opacity-[0.55]");
    expect(gridRow(3).className).not.toContain("opacity-[0.55]");
    // Sections stay as landmarks; faded rows stay editable.
    expect(gridRow(1).className).not.toContain("opacity-[0.55]");
    expect(within(gridRow(2)).getByRole("button", { name: "Title, row 2" })).toBeEnabled();
    expect(within(gridRow(3)).getByRole("button", { name: "Video, row 3" }).className).toContain("text-foreground");
    expect(call("rpc:move_run_of_show_column")).toHaveLength(0);
  });

  it("edges a row with something to check in its tone", () => {
    const id = SCAN_ROWS[2].id;
    renderGrid({ rows: SCAN_ROWS, columns: COLS, problemTones: new Map([[id, "risk"]]) });
    expect(gridRow(3)).toHaveAttribute("data-problem", "risk");
    expect(gridRow(2)).not.toHaveAttribute("data-problem");
  });

  it("Artists focus keeps rows with linked people", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS, focusKey: "artists" });
    expect(gridRow(3).className).not.toContain("opacity-[0.55]");
    expect(gridRow(6).className).toContain("opacity-[0.55]");
  });

  it("a focus on a column that is gone shows the grid as stored", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS, focusKey: "gone" });
    expect(headerLabels()).toEqual(["Time", "Length", "Title", "Artists", "Audio", "Video"]);
    expect(gridRow(2).className).not.toContain("opacity-[0.55]");
  });

  it("gives every movable column a grabber, and Time, Length and Title none", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    for (const name of ["Artists", "Audio", "Video"]) {
      expect(screen.getByRole("button", { name: `Move column ${name}` })).toBeInTheDocument();
    }
    for (const name of ["Time", "Length", "Title"]) {
      expect(screen.queryByRole("button", { name: `Move column ${name}` })).toBeNull();
    }
  });

  it("moves a column with the keyboard through the column menu's one-step move", async () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    const grab = screen.getByRole("button", { name: "Move column Video" });
    fireEvent.keyDown(grab, { key: " " });
    expect(grab).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Video picked up/)).toBeInTheDocument();
    fireEvent.keyDown(grab, { key: "ArrowLeft" });
    expect(screen.getByText("Video at position 5 of 6.")).toBeInTheDocument();
    const audioHead = screen.getAllByRole("columnheader").find((h) => h.textContent === "Audio")!;
    expect(audioHead.querySelector("[data-drop-line]")).not.toBeNull();
    fireEvent.keyDown(grab, { key: "ArrowLeft" });
    // Never in front of Time, Length and Title.
    fireEvent.keyDown(grab, { key: "ArrowLeft" });
    fireEvent.keyDown(grab, { key: "ArrowLeft" });
    fireEvent.keyDown(grab, { key: "Enter" });
    expect(screen.getByText("Video dropped at position 4 of 6.")).toBeInTheDocument();
    await waitFor(() => expect(call("rpc:move_run_of_show_column")).toHaveLength(2));
    for (const c of call("rpc:move_run_of_show_column")) {
      expect(c.args[0]).toEqual({ p_sheet: "s1", p_key: "video", p_dir: -1 });
    }
  });

  it("Escape puts a picked up column back without saving", () => {
    renderGrid({ rows: SCAN_ROWS, columns: COLS });
    const grab = screen.getByRole("button", { name: "Move column Artists" });
    fireEvent.keyDown(grab, { key: "Enter" });
    fireEvent.keyDown(grab, { key: "ArrowRight" });
    fireEvent.keyDown(grab, { key: "Escape" });
    expect(screen.getByText("Moving Artists cancelled.")).toBeInTheDocument();
    expect(grab).toHaveAttribute("aria-pressed", "false");
    expect(call("rpc:move_run_of_show_column")).toHaveLength(0);
  });

  it("under a focus the live row keeps its wash, Now chip and progress line", () => {
    renderGrid({
      rows: SCAN_ROWS,
      columns: COLS,
      focusKey: "video",
      live: {
        statuses: new Map<string, RowLiveStatus>([["a", "current"], ["b", "next"]]),
        progress: 0.25,
        actual: new Map(),
        remaining: 600,
      },
    });
    const doors = gridRow(2);
    expect(doors.className).not.toContain("opacity-[0.55]");
    expect(doors.className).toContain("bg-accent-tint");
    expect(within(doors).getByText("Now")).toBeInTheDocument();
    expect((doors.querySelector("[data-live-fill]") as HTMLElement).style.width).toBe("25%");
    // The live row shows its time left in place of the length bar.
    expect(doors.querySelector("[data-length-bar]")).toBeNull();
  });
});
