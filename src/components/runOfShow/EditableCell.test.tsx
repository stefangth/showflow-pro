import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { EditableCell } from "./EditableCell";

function setup(over: Partial<React.ComponentProps<typeof EditableCell>> = {}) {
  const onCommit = vi.fn();
  const props = {
    value: "Opening",
    onCommit,
    maxLength: 20,
    ariaLabel: "Title",
    ...over,
  };
  const utils = renderWithProviders(<EditableCell {...props} />);
  return { onCommit, props, ...utils };
}
const start = () =>
  fireEvent.click(screen.getByRole("button", { name: "Title" }));
const input = () => screen.getByLabelText("Title") as HTMLInputElement;

describe("EditableCell", () => {
  it("commits on Enter when the value changed", () => {
    const { onCommit } = setup();
    start();
    fireEvent.change(input(), { target: { value: "Closing" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith("Closing");
    expect(screen.getByRole("button", { name: "Title" })).toHaveTextContent(
      "Closing",
    );
  });

  it("commits on blur", () => {
    const { onCommit } = setup();
    start();
    fireEvent.change(input(), { target: { value: "Closing" } });
    fireEvent.blur(input());
    expect(onCommit).toHaveBeenCalledWith("Closing");
  });

  it("starts editing on Enter from the display button", () => {
    setup();
    fireEvent.keyDown(screen.getByRole("button", { name: "Title" }), {
      key: "Enter",
    });
    expect(input()).toBeInTheDocument();
  });

  it("does not commit an unchanged value", () => {
    const { onCommit } = setup();
    start();
    fireEvent.keyDown(input(), { key: "Enter" });
    start();
    fireEvent.blur(input());
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("Escape restores the original value", () => {
    const { onCommit } = setup();
    start();
    fireEvent.change(input(), { target: { value: "Closing" } });
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Title" })).toHaveTextContent(
      "Opening",
    );
  });

  it("keeps typed text when the value prop changes during editing", () => {
    const { rerender, props } = setup();
    start();
    fireEvent.change(input(), { target: { value: "Mine" } });
    rerender(<EditableCell {...props} value="Theirs" />);
    expect(input().value).toBe("Mine");
  });

  it("adopts the latest prop when editing ends without a change", () => {
    const { rerender, props } = setup();
    start();
    rerender(<EditableCell {...props} value="Theirs" />);
    fireEvent.keyDown(input(), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Title" })).toHaveTextContent(
      "Theirs",
    );
  });

  it("enforces maxLength on the input", () => {
    setup({ maxLength: 5 });
    start();
    expect(input()).toHaveAttribute("maxLength", "5");
  });

  it("blocks the commit and shows the validation message", () => {
    const { onCommit } = setup({
      validate: (v) => (v === "abc" ? "grid.badDuration" : null),
    });
    start();
    fireEvent.change(input(), { target: { value: "abc" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter a length/);
    expect(input()).toBeInTheDocument();
  });

  it("resets to the prop when the commit fails", async () => {
    const { onCommit } = setup();
    onCommit.mockRejectedValueOnce(new Error("nope"));
    start();
    fireEvent.change(input(), { target: { value: "Closing" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(
      await screen.findByRole("button", { name: "Title" }),
    ).toHaveTextContent("Opening");
  });

  it("multiline: Shift+Enter does not commit, Enter does", () => {
    const { onCommit } = setup({ multiline: true });
    start();
    fireEvent.change(input(), { target: { value: "a\nb" } });
    fireEvent.keyDown(input(), { key: "Enter", shiftKey: true });
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onCommit).toHaveBeenCalledWith("a\nb");
  });

  it("blur with an invalid draft reverts and leaves edit mode", () => {
    const { onCommit } = setup({
      validate: (v) => (v === "bad" ? "grid.badDuration" : null),
    });
    start();
    fireEvent.change(input(), { target: { value: "bad" } });
    fireEvent.blur(input());
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Title" })).toHaveTextContent(
      "Opening",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reopens on the committed text and treats the old value as a change", () => {
    const { onCommit } = setup();
    start();
    fireEvent.change(input(), { target: { value: "Closing" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    start();
    expect(input().value).toBe("Closing");
    fireEvent.change(input(), { target: { value: "Opening" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onCommit).toHaveBeenLastCalledWith("Opening");
  });

  it("normalize: an equivalent text sends nothing and shows the canonical form", () => {
    const norm = (t: string) => (t === "90" ? "1:30" : t);
    const { onCommit } = setup({ value: "1:30", normalize: norm });
    start();
    fireEvent.change(input(), { target: { value: "90" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Title" })).toHaveTextContent(
      "1:30",
    );
  });
});
