import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { DisplayColumn } from "@/lib/runOfShow/columns";
import { ColumnMenu, ColumnsMenu } from "./ColumnMenu";

const open = (name: string | RegExp) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

function setup(over: { isFirst?: boolean; isLiveNotes?: boolean; onToggleLiveNotes?: () => void } = {}) {
  const props = {
    label: "Audio",
    isFirst: false,
    isLast: false,
    onRename: vi.fn(),
    onHide: vi.fn(),
    onMove: vi.fn(),
    onRemove: vi.fn(),
    ...over,
  };
  renderWithProviders(<ColumnMenu {...props} />);
  return props;
}

describe("ColumnMenu", () => {
  it("rename commits the trimmed label", async () => {
    const p = setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByLabelText("Column name");
    fireEvent.change(input, { target: { value: "  Sound " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(p.onRename).toHaveBeenCalledWith("Sound");
  });

  it("rename refuses an empty label", async () => {
    const p = setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    fireEvent.change(await screen.findByLabelText("Column name"), {
      target: { value: "   " },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(p.onRename).not.toHaveBeenCalled();
  });

  it("hide and move call back; edges are disabled", async () => {
    const p = setup({ isFirst: true });
    open("Options for column Audio");
    expect(await screen.findByRole("menuitem", { name: "Move left" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("menuitem", { name: "Move right" }));
    expect(p.onMove).toHaveBeenCalledWith(1);
  });

  it("hide commits", async () => {
    const p = setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Hide" }));
    expect(p.onHide).toHaveBeenCalled();
  });

  it("remove warns that the text is deleted and offers Hide", async () => {
    setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    expect(await screen.findByText(/deletes the text typed into it from every row/)).toBeInTheDocument();
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
  });

  it("a cancelled rename reopens showing the current label", async () => {
    setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    fireEvent.change(await screen.findByLabelText("Column name"), { target: { value: "Abandoned" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    expect(await screen.findByLabelText("Column name")).toHaveValue("Audio");
  });

  it("remove asks first", async () => {
    const p = setup();
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
    expect(p.onRemove).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Remove column" }));
    expect(p.onRemove).toHaveBeenCalled();
  });
});

describe("ColumnMenu built-in mode", () => {
  function setupBuiltin(renamed: boolean, over: { canHide?: boolean } = {}) {
    const props = {
      label: renamed ? "Duration" : "Length",
      isFirst: false,
      isLast: false,
      onRename: vi.fn(),
      onHide: vi.fn(),
      onMove: vi.fn(),
      builtin: { defaultLabel: "Length", renamed, onReset: vi.fn() },
      ...over,
    } as React.ComponentProps<typeof ColumnMenu>;
    renderWithProviders(<ColumnMenu {...props} />);
    return props as typeof props & { builtin: { onReset: ReturnType<typeof vi.fn> } };
  }

  it("built-in menu shows reset with default and lock footer, no Remove", async () => {
    const p = setupBuiltin(true);
    open("Options for column Duration");
    const reset = await screen.findByRole("menuitem", { name: /Reset to default name/ });
    expect(reset).toHaveTextContent("Length");
    expect(screen.getByRole("menuitem", { name: "Rename" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Hide" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Move left" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Move right" })).toBeInTheDocument();
    expect(screen.getByText("Built in. It can be hidden or moved but not removed.")).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Remove" })).not.toBeInTheDocument();
    fireEvent.click(reset);
    expect(p.builtin.onReset).toHaveBeenCalled();
  });

  it("reset is only offered once the built-in was renamed", async () => {
    setupBuiltin(false);
    open("Options for column Length");
    await screen.findByRole("menuitem", { name: "Rename" });
    expect(screen.queryByRole("menuitem", { name: /Reset to default name/ })).not.toBeInTheDocument();
  });

  it("Hide disabled with tooltip on the last visible column", async () => {
    const p = setupBuiltin(false, { canHide: false });
    open("Options for column Length");
    const hide = await screen.findByRole("menuitem", { name: "Hide" });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    expect(hide).toHaveAccessibleDescription("At least one column has to stay visible.");
    fireEvent.click(hide);
    expect(p.onHide).not.toHaveBeenCalled();
  });
});

const hiddenCol = (over: Partial<DisplayColumn>): DisplayColumn => ({
  key: "light",
  kind: "cell",
  label: "Light",
  defaultLabel: null,
  customLabel: false,
  width: 160,
  visible: false,
  ...over,
});

describe("ColumnsMenu", () => {
  const hidden = [hiddenCol({})];

  it("adds a column with the typed label", async () => {
    const onAdd = vi.fn();
    renderWithProviders(<ColumnsMenu hidden={[]} atLimit={false} onAdd={onAdd} onShow={vi.fn()} />);
    open("Columns");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add column" }));
    fireEvent.change(await screen.findByLabelText("Column name"), { target: { value: "Pyro" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onAdd).toHaveBeenCalledWith("Pyro");
  });

  it("reopens empty after adding a column", async () => {
    renderWithProviders(<ColumnsMenu hidden={[]} atLimit={false} onAdd={vi.fn()} onShow={vi.fn()} />);
    open("Columns");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add column" }));
    fireEvent.change(await screen.findByLabelText("Column name"), { target: { value: "Pyro" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    open("Columns");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add column" }));
    expect(await screen.findByLabelText("Column name")).toHaveValue("");
  });

  it("is disabled at the limit and says why", async () => {
    renderWithProviders(<ColumnsMenu hidden={[]} atLimit onAdd={vi.fn()} onShow={vi.fn()} />);
    open("Columns");
    expect(await screen.findByRole("menuitem", { name: "Add column" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("This sheet has the maximum of 12 columns.")).toBeInTheDocument();
  });

  it("lists hidden columns and shows one again", async () => {
    const onShow = vi.fn();
    renderWithProviders(<ColumnsMenu hidden={hidden} atLimit={false} onAdd={vi.fn()} onShow={onShow} />);
    open(/^Columns/);
    expect(await screen.findByText("Hidden columns")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Unhide Light" }));
    expect(onShow).toHaveBeenCalledWith(hidden[0]);
  });

  it("hidden built-in listed under Hidden columns with built in hint; button says 2 hidden", async () => {
    const time = hiddenCol({ key: "time", kind: "time", label: "Time", defaultLabel: "Time", width: 80 });
    renderWithProviders(
      <ColumnsMenu hidden={[time, hidden[0]]} atLimit={false} onAdd={vi.fn()} onShow={vi.fn()} />,
    );
    const trigger = screen.getByRole("button", { name: /Columns/ });
    expect(trigger).toHaveTextContent("2 hidden");
    fireEvent.keyDown(trigger, { key: "Enter" });
    const item = await screen.findByRole("menuitem", { name: /Unhide Time/ });
    expect(item).toHaveTextContent("built in");
    expect(screen.getByRole("menuitem", { name: "Unhide Light" })).not.toHaveTextContent("built in");
  });

  it("the button has no count with nothing hidden", () => {
    renderWithProviders(<ColumnsMenu hidden={[]} atLimit={false} onAdd={vi.fn()} onShow={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Columns" })).toBeInTheDocument();
  });
});

describe("ColumnMenu show while calling", () => {
  it("a visible department column offers Show while calling and calls back", async () => {
    const p = setup({ isLiveNotes: false, onToggleLiveNotes: vi.fn() });
    open("Options for column Audio");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Show while calling" }));
    expect(p.onToggleLiveNotes).toHaveBeenCalledTimes(1);
  });

  it("the picked column reads Stop showing while calling with a check", async () => {
    setup({ isLiveNotes: true, onToggleLiveNotes: vi.fn() });
    open("Options for column Audio");
    const item = await screen.findByRole("menuitem", { name: /Stop showing while calling/ });
    expect(item.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Show while calling" })).toBeNull();
  });

  it("offers neither without the handler (hidden columns are never rendered) and for built-ins", async () => {
    setup();
    open("Options for column Audio");
    await screen.findByRole("menuitem", { name: "Rename" });
    expect(screen.queryByRole("menuitem", { name: /while calling/ })).toBeNull();
  });

  it("a built-in column never offers it even when handed the handler", async () => {
    renderWithProviders(
      <ColumnMenu
        label="Title"
        isFirst={false}
        isLast={false}
        onRename={vi.fn()}
        onHide={vi.fn()}
        onMove={vi.fn()}
        isLiveNotes={false}
        onToggleLiveNotes={vi.fn()}
        builtin={{ defaultLabel: "Title", renamed: false, onReset: vi.fn() }}
      />,
    );
    open("Options for column Title");
    await screen.findByRole("menuitem", { name: "Rename" });
    expect(screen.queryByRole("menuitem", { name: /while calling/ })).toBeNull();
  });
});
