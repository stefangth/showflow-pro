import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  EMPTY_SELECTION,
  pickRange,
  pickedInOrder,
  pruneSelection,
  toggleRow,
  useRowSelection,
} from "./useRowSelection";

const ORDER = ["a", "b", "c", "d", "e"];

describe("row selection logic", () => {
  it("toggle picks, then unpicks, and moves the anchor", () => {
    const one = toggleRow(EMPTY_SELECTION, "b");
    expect([...one.picked]).toEqual(["b"]);
    expect(one.anchor).toBe("b");
    const two = toggleRow(one, "b");
    expect(two.picked.size).toBe(0);
    expect(two.anchor).toBe("b");
  });

  it("shift picks the range between the anchor and the row, either direction", () => {
    const down = pickRange(toggleRow(EMPTY_SELECTION, "b"), ORDER, "d");
    expect(pickedInOrder(down, ORDER)).toEqual(["b", "c", "d"]);
    const up = pickRange(toggleRow(EMPTY_SELECTION, "e"), ORDER, "c");
    expect(pickedInOrder(up, ORDER)).toEqual(["c", "d", "e"]);
  });

  it("shift without an anchor is a plain toggle", () => {
    const sel = pickRange(EMPTY_SELECTION, ORDER, "c");
    expect(pickedInOrder(sel, ORDER)).toEqual(["c"]);
  });

  it("prune drops gone rows and a gone anchor, and keeps identity when nothing changed", () => {
    const sel = pickRange(toggleRow(EMPTY_SELECTION, "a"), ORDER, "c");
    expect(pruneSelection(sel, ORDER)).toBe(sel);
    const pruned = pruneSelection(sel, ["a", "b", "d"]);
    expect(pickedInOrder(pruned, ORDER)).toEqual(["a", "b"]);
    expect(pruned.anchor).toBeNull();
  });

  it("orders picked ids by the sheet, not by click order", () => {
    let sel = toggleRow(EMPTY_SELECTION, "d");
    sel = toggleRow(sel, "a");
    expect(pickedInOrder(sel, ORDER)).toEqual(["a", "d"]);
  });
});

describe("useRowSelection", () => {
  it("clicks, shift clicks, clears and prunes after a refetch", () => {
    const { result, rerender } = renderHook(
      ({ order }) => useRowSelection(order),
      { initialProps: { order: ORDER } },
    );
    act(() => result.current.click("b", false));
    act(() => result.current.click("d", true));
    expect(result.current.ordered).toEqual(["b", "c", "d"]);
    rerender({ order: ["a", "b", "d", "e"] });
    expect(result.current.ordered).toEqual(["b", "d"]);
    expect(result.current.count).toBe(2);
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
  });
});
