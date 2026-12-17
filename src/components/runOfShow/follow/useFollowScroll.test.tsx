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

function Harness({
  currentId,
  active,
  ids = ["a", "b", "c"],
}: {
  currentId: string | null;
  active: boolean;
  ids?: string[];
}) {
  api = useFollowScroll(currentId, active);
  return (
    <div>
      <div role="dialog" data-testid="dialog" />
      <div data-radix-popper-content-wrapper="" data-testid="popper" />
      {ids.map((id) => (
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
    ["wheel", () => fireEvent.wheel(window, { deltaY: 40 })],
    [
      "touchmove",
      () => {
        fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: 300 }] });
        fireEvent.touchMove(window, { touches: [{ clientX: 102, clientY: 260 }] });
      },
    ],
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

  it("sideways wheels and swipes keep follow on", () => {
    render(<Harness currentId="a" active />);
    act(() => {
      fireEvent.wheel(window, { deltaX: 60, deltaY: 0 });
      fireEvent.wheel(window, { deltaX: 60, deltaY: 20 });
      fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: 300 }] });
      fireEvent.touchMove(window, { touches: [{ clientX: 40, clientY: 290 }] });
    });
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
  });

  it("a small vertical jitter or a two finger gesture keeps follow on", () => {
    render(<Harness currentId="a" active />);
    act(() => {
      fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: 300 }] });
      fireEvent.touchMove(window, { touches: [{ clientX: 100, clientY: 294 }] });
      fireEvent.touchStart(window, { touches: [{ clientX: 100, clientY: 300 }, { clientX: 200, clientY: 300 }] });
      fireEvent.touchMove(window, { touches: [{ clientX: 100, clientY: 200 }, { clientX: 200, clientY: 200 }] });
    });
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
  });

  it.each(["dialog", "popper"])("scrolling inside a %s keeps follow on", (id) => {
    render(<Harness currentId="a" active />);
    const target = screen.getByTestId(id);
    act(() => {
      fireEvent.wheel(target, { deltaY: 40 });
      fireEvent.touchStart(target, { touches: [{ clientX: 100, clientY: 300 }] });
      fireEvent.touchMove(target, { touches: [{ clientX: 100, clientY: 200 }] });
      fireEvent.keyDown(target, { key: "PageDown" });
    });
    expect(screen.getByTestId("follow")).toHaveTextContent("true");
  });

  it("centres a current row that mounts after it became current, once", () => {
    const { rerender } = render(<Harness currentId="c" active ids={["a", "b"]} />);
    expect(scrollIntoView).not.toHaveBeenCalled();
    rerender(<Harness currentId="c" active ids={["a", "b", "c"]} />);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(lastTarget()).toBe(screen.getByTestId("c"));
  });

  it("does not centre a late current row while follow is off", () => {
    const { rerender } = render(<Harness currentId="c" active ids={["a", "b"]} />);
    act(() => api.setFollow(false));
    rerender(<Harness currentId="c" active ids={["a", "b", "c"]} />);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("jump to now scrolls and turns follow back on", () => {
    render(<Harness currentId="b" active />);
    act(() => fireEvent.wheel(window, { deltaY: 40 }));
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
