import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import type { RunOfShowRowWithArtists } from "@/data/runOfShow";
import type { RunOfShowSheet } from "@/types";
import { buildRunOfShowView } from "@/lib/runOfShow/viewModel";
import { RunOfShowGrid } from "./RunOfShowGrid";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
const { client } = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

const sheet = {
  id: "s1",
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
  opts: { readOnly?: boolean; rows?: RunOfShowRowWithArtists[] } = {},
) {
  fake = createFakeSupabase({
    "rpc:insert_run_of_show_row": { data: "new", error: null },
  });
  Object.assign(client, fake);
  return renderWithProviders(
    <RunOfShowGrid
      sheet={sheet}
      view={view(opts.rows)}
      columns={sheet.columns}
      readOnly={opts.readOnly ?? false}
    />,
  );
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
  });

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

  it("readOnly renders no inputs, menu, handle or add button, and never mutates", () => {
    renderGrid({ readOnly: true });
    expect(screen.getByText("Opening")).toBeInTheDocument();
    expect(screen.getByText("Playback")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Drag to reorder/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Opening"));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method !== "from")).toHaveLength(0);
  });
});
