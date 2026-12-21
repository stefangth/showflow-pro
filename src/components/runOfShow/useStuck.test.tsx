import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useStuck } from "./useStuck";

function rect(el: Element, top: number, height: number) {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
}

function Probe() {
  const { sentinelRef, stuck } = useStuck<HTMLDivElement>();
  return (
    <div>
      <div ref={sentinelRef} data-testid="sentinel" />
      <p>{stuck ? "stuck" : "flowing"}</p>
    </div>
  );
}

describe("useStuck", () => {
  it("is stuck once the line above the bar scrolls past the top of the scroll box", () => {
    render(
      <main data-testid="main" style={{ overflowY: "auto" }}>
        <Probe />
      </main>,
    );
    const main = screen.getByTestId("main");
    const sentinel = screen.getByTestId("sentinel");
    rect(main, 50, 700);
    rect(sentinel, 300, 0);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(screen.getByText("flowing")).toBeInTheDocument();

    rect(sentinel, 40, 0);
    act(() => {
      main.dispatchEvent(new Event("scroll"));
    });
    expect(screen.getByText("stuck")).toBeInTheDocument();

    rect(sentinel, 50, 0);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByText("flowing")).toBeInTheDocument();
  });
});
