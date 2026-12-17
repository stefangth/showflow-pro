import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useFollowScroll } from "./useFollowScroll";

const scrollIntoView = vi.fn();
let original: typeof Element.prototype.scrollIntoView;

beforeEach(() => {
  original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scrollIntoView;
  scrollIntoView.mockClear();
});
afterEach(() => {
  Element.prototype.scrollIntoView = original;
});

let api: ReturnType<typeof useFollowScroll>;

function Harness({ currentId, active }: { currentId: string | null; active: boolean }) {
  api = useFollowScroll(currentId, active);
  return (
    <div>
      {["a", "b", "c"].map((id) => (
        <div key={id} ref={api.rowRef(id)} data-testid={id} />
      ))}
      <input aria-label="search" />
      <span data-testid="follow">{String(api.follow)}</span>
    </div>
  );
}

const lastTarget = () => scrollIntoView.mock.contexts.at(-1) as HTMLElement;

describe("useFollowScroll", () => {
  it("centres each new current row while following", () => {
    const { rerender } = render(<Harness currentId="a" active />);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "center" });
    expect(lastTarget()).toBe(screen.getByTestId("a"));
    rerender(<Harness currentId="b" active />);
    expect(lastTarget()).toBe(screen.getByTestId("b"));
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["wheel", () => fireEvent.wheel(window)],
    ["touchmove", () => fireEvent.touchMove(window)],
    ["keydown", () => fireEvent.keyDown(window, { key: "PageDown" })],
  ])("a user %s scroll turns follow off", (_, scroll) => {
    const { rerender } = render(<Harness currentId="a" active />);
    act(() => scroll());
    expect(screen.getByTestId("follow")).toHaveTextContent("false");
    scrollIntoView.mockClear();
    rerender(<Harness currentId="b" active />);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("ignores keys that do not scroll and keys typed into a field", () => {
    render(<Harness currentId="a" active />);
    act(() => {
      fireEvent.keyDown(window, { key: "a" });
      fireEvent.keyDown(screen.getByLabelText("search"), { key: "ArrowDown" });
    });
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
  });

  it("programmatic scrolls do not turn follow off", () => {
    render(<Harness currentId="a" active />);
    act(() => {
      fireEvent.scroll(window);
    });
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
  });

  it("jump to now scrolls and turns follow back on", () => {
    render(<Harness currentId="b" active />);
    act(() => fireEvent.wheel(window));
    scrollIntoView.mockClear();
    act(() => api.jumpToNow());
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(lastTarget()).toBe(screen.getByTestId("b"));
  });

  it("never scrolls while not live", () => {
    const { rerender } = render(<Harness currentId="a" active={false} />);
    rerender(<Harness currentId="b" active={false} />);
    act(() => api.jumpToNow());
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("setFollow turns it off and on", () => {
    render(<Harness currentId="a" active />);
    act(() => api.setFollow(false));
    expect(screen.getByTestId("follow")).toHaveTextContent("false");
    scrollIntoView.mockClear();
    act(() => api.setFollow(true));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
