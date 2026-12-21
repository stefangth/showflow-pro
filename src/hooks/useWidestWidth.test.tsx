import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, waitFor } from "@testing-library/react";
import { useWidestWidth } from "./useWidestWidth";

function Probe({ widths, onWidth }: { widths: number[]; onWidth: (w: number | null) => void }) {
  const { measure, width } = useWidestWidth();
  onWidth(width);
  return (
    <div>
      {widths.map((w, i) => (
        <span key={`${i}-${w}`} data-w={w} ref={measure} />
      ))}
    </div>
  );
}

describe("useWidestWidth", () => {
  afterEach(() => vi.restoreAllMocks());

  function fakeWidths() {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const w = Number(this.dataset.w ?? 0);
      return { width: w, height: 0, top: 0, left: 0, right: w, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    });
  }

  it("reports the widest element, rounded up", () => {
    fakeWidths();
    let seen: number | null = null;
    render(<Probe widths={[80.2, 120.4, 96]} onWidth={(w) => (seen = w)} />);
    expect(seen).toBe(121);
  });

  it("is null when nothing has a width, so the caller keeps its fallback", () => {
    let seen: number | null = 1;
    render(<Probe widths={[0, 0]} onWidth={(w) => (seen = w)} />);
    expect(seen).toBeNull();
  });

  it("shrinks when the widest element goes away", async () => {
    fakeWidths();
    let seen: number | null = null;
    const { rerender } = render(<Probe widths={[80, 200]} onWidth={(w) => (seen = w)} />);
    expect(seen).toBe(200);
    await act(async () => {
      rerender(<Probe widths={[80]} onWidth={(w) => (seen = w)} />);
    });
    await waitFor(() => expect(seen).toBe(80));
  });
});
