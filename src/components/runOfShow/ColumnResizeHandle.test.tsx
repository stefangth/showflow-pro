import { afterAll, beforeAll, describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ColumnResizeHandle } from "./ColumnResizeHandle";

// jsdom has no PointerEvent, so fireEvent.pointer* would drop clientX.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
beforeAll(() => {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const onCommit = vi.fn();
  const onPreview = vi.fn();
  render(
    <ColumnResizeHandle label="Resize column Audio" width={160} onPreview={onPreview} onCommit={onCommit} />,
  );
  const handle = screen.getByRole("separator", { name: "Resize column Audio" });
  // jsdom has no pointer capture.
  handle.setPointerCapture = vi.fn();
  handle.releasePointerCapture = vi.fn();
  return { handle, onCommit, onPreview };
}
const drag = (h: HTMLElement, from: number, to: number) => {
  fireEvent.pointerDown(h, { clientX: from, pointerId: 1 });
  fireEvent.pointerMove(h, { clientX: to, pointerId: 1 });
  fireEvent.pointerUp(h, { clientX: to, pointerId: 1 });
};

describe("ColumnResizeHandle", () => {
  it("exposes separator semantics", () => {
    const { handle } = setup();
    expect(handle).toHaveAttribute("aria-orientation", "vertical");
    expect(handle).toHaveAttribute("aria-valuenow", "160");
    expect(handle).toHaveAttribute("aria-valuemin", "80");
    expect(handle).toHaveAttribute("aria-valuemax", "480");
  });
  it("commits once on pointer up, previewing live", () => {
    const { handle, onCommit, onPreview } = setup();
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 140, pointerId: 1 });
    expect(onPreview).toHaveBeenLastCalledWith(200);
    expect(onCommit).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientX: 140, pointerId: 1 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(200);
  });
  it("clamps a long drag to 480", () => {
    const { handle, onCommit } = setup();
    drag(handle, 0, 1000);
    expect(onCommit).toHaveBeenCalledWith(480);
  });
  it("a click without movement commits nothing", () => {
    const { handle, onCommit } = setup();
    drag(handle, 50, 50);
    expect(onCommit).not.toHaveBeenCalled();
  });
  it("arrow keys change by 16 and commit", () => {
    const { handle, onCommit } = setup();
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(onCommit).toHaveBeenLastCalledWith(176);
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(onCommit).toHaveBeenLastCalledWith(144);
  });

  it("restores the saved width when pointer capture is lost mid-drag", () => {
    const { handle, onCommit, onPreview } = setup();
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 140, pointerId: 1 });
    fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    expect(onPreview).toHaveBeenLastCalledWith(160);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("prevents default on pointer down to avoid text selection", () => {
    const { handle } = setup();
    expect(fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1, cancelable: true })).toBe(false);
  });
});
