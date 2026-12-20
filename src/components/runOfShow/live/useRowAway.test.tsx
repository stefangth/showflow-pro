import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

import { useRowAway } from "./useRowAway";

function box(top: number, height: number): HTMLElement {
  const el = document.createElement("div");
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) });
  return el;
}

async function frame() {
  await act(async () => {
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

describe("useRowAway", () => {
  const bar = { current: box(0, 80) };

  it("is false while the row is in view below the bar", async () => {
    const { result } = renderHook(() => useRowAway(box(200, 40), bar));
    await frame();
    expect(result.current).toBe(false);
  });

  it("is true once the row has gone under the bar, and again false when it comes back", async () => {
    let top = 200;
    const row = document.createElement("div");
    row.getBoundingClientRect = () => ({ top, bottom: top + 40, height: 40, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) });
    const { result } = renderHook(() => useRowAway(row, bar));
    await frame();
    top = 20;
    window.dispatchEvent(new Event("scroll"));
    await frame();
    expect(result.current).toBe(true);
    top = 300;
    window.dispatchEvent(new Event("scroll"));
    await frame();
    expect(result.current).toBe(false);
  });

  it("is true below the window", async () => {
    const { result } = renderHook(() => useRowAway(box(window.innerHeight + 10, 40), bar));
    await frame();
    expect(result.current).toBe(true);
  });

  it("is false without a row or for a row with no size", async () => {
    const none = renderHook(() => useRowAway(null, bar));
    const flat = renderHook(() => useRowAway(box(-500, 0), bar));
    await frame();
    expect(none.result.current).toBe(false);
    expect(flat.result.current).toBe(false);
  });
});
