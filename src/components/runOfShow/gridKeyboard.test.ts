import { describe, it, expect } from "vitest";
import { bandCol, navKeys, nextCell } from "./gridKeyboard";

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

const col = (key: string, kind = key) => ({ key, kind });
const DEFAULT = [col("time"), col("duration"), col("title"), col("artists")];

describe("navKeys and bandCol", () => {
  it("Tab across a department column placed first", () => {
    const nav = navKeys([col("notes", "cell"), ...DEFAULT, col("audio", "cell")]);
    // Time and Artists have no focusable cell.
    expect(nav).toEqual(["notes", "duration", "title", "audio"]);
    const size = { rows: 2, cols: nav.length };
    const tab = nextCell({ row: 0, col: 0 }, "Tab", size);
    expect(nav[tab.col]).toBe("duration");
    const wrap = nextCell({ row: 0, col: nav.length - 1 }, "Tab", size);
    expect(wrap).toEqual({ row: 1, col: 0 });
    expect(nav[wrap.col]).toBe("notes");
  });

  it("Tab skips hidden Length", () => {
    const nav = navKeys([col("time"), col("title"), col("audio", "cell")]);
    expect(nav).toEqual(["title", "audio"]);
    const next = nextCell({ row: 0, col: nav.indexOf("title") }, "Tab", {
      rows: 1,
      cols: nav.length,
    });
    expect(nav[next.col]).toBe("audio");
  });

  it("bands sit under Title", () => {
    const nav = navKeys([col("audio", "cell"), ...DEFAULT]);
    expect(bandCol(nav)).toBe(nav.indexOf("title"));
  });

  it("ArrowDown into a band with Title hidden", () => {
    const nav = navKeys([col("time"), col("duration"), col("audio", "cell")]);
    expect(bandCol(nav)).toBe(0);
    // From Length on an item row straight down onto the band's title.
    expect(
      nextCell({ row: 0, col: nav.indexOf("duration") }, "ArrowDown", {
        rows: 2,
        cols: nav.length,
      }),
    ).toEqual({ row: 1, col: bandCol(nav) });
  });
});
