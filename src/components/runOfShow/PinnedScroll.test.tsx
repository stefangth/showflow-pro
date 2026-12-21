import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PinnedScroll } from "./PinnedScroll";

describe("PinnedScroll", () => {
  it("puts the labels in a sticky box outside the sideways scroller, and keeps them in step", () => {
    render(
      <PinnedScroll header={<div>Labels</div>}>
        <div>Rows</div>
      </PinnedScroll>,
    );
    const head = screen.getByTestId("pinned-scroll-header");
    expect(head.className).toContain("sticky");
    const scroller = screen.getByText("Rows").parentElement as HTMLElement;
    expect(head.contains(scroller)).toBe(false);
    scroller.scrollLeft = 120;
    fireEvent.scroll(scroller);
    expect((screen.getByText("Labels").parentElement as HTMLElement).scrollLeft).toBe(120);
  });

  it("renders no label box without labels", () => {
    render(
      <PinnedScroll>
        <div>Rows</div>
      </PinnedScroll>,
    );
    expect(screen.queryByTestId("pinned-scroll-header")).toBeNull();
  });
});
