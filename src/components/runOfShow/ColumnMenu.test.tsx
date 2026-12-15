import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { ColumnMenu, ColumnsMenu } from "./ColumnMenu";

const open = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

function setup(over: Partial<React.ComponentProps<typeof ColumnMenu>> = {}) {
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

describe("ColumnsMenu", () => {
  const hidden = [{ key: "light", label: "Light", width: 160, visible: false }];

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
    open("Columns");
    expect(await screen.findByText("Hidden columns")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Light" }));
    expect(onShow).toHaveBeenCalledWith("light");
  });
});
