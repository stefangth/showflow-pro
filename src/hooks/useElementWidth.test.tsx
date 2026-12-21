import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useElementWidth } from "./useElementWidth";

function Probe() {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  return <div ref={ref} data-testid="probe">{width}</div>;
}

describe("useElementWidth", () => {
  afterEach(() => vi.restoreAllMocks());

  it("measures once before paint, without waiting for the observer", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 640 } as DOMRect);
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("640");
  });

  it("reads 0 when the element has no layout", () => {
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("0");
  });
});
