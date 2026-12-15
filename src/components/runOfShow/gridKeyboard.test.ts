import { describe, it, expect } from "vitest";
import { nextCell } from "./gridKeyboard";

const size = { rows: 3, cols: 4 };

describe("nextCell", () => {
  it("moves rows within a column and clamps", () => {
    expect(nextCell({ row: 1, col: 2 }, "ArrowDown", size)).toEqual({
      row: 2,
      col: 2,
    });
    expect(nextCell({ row: 2, col: 2 }, "ArrowDown", size)).toEqual({
      row: 2,
      col: 2,
    });
    expect(nextCell({ row: 1, col: 2 }, "ArrowUp", size)).toEqual({
      row: 0,
      col: 2,
    });
    expect(nextCell({ row: 0, col: 2 }, "ArrowUp", size)).toEqual({
      row: 0,
      col: 2,
    });
  });

  it("Tab moves across columns and wraps to the next row", () => {
    expect(nextCell({ row: 0, col: 1 }, "Tab", size)).toEqual({
      row: 0,
      col: 2,
    });
    expect(nextCell({ row: 0, col: 3 }, "Tab", size)).toEqual({
      row: 1,
      col: 0,
    });
  });

  it("Shift+Tab moves back and wraps to the previous row", () => {
    expect(nextCell({ row: 1, col: 2 }, "ShiftTab", size)).toEqual({
      row: 1,
      col: 1,
    });
    expect(nextCell({ row: 1, col: 0 }, "ShiftTab", size)).toEqual({
      row: 0,
      col: 3,
    });
  });

  it("clamps at both ends", () => {
    expect(nextCell({ row: 2, col: 3 }, "Tab", size)).toEqual({
      row: 2,
      col: 3,
    });
    expect(nextCell({ row: 0, col: 0 }, "ShiftTab", size)).toEqual({
      row: 0,
      col: 0,
    });
  });

  it("survives an empty grid", () => {
    expect(nextCell({ row: 0, col: 0 }, "Tab", { rows: 0, cols: 0 })).toEqual({
      row: 0,
      col: 0,
    });
  });
});
