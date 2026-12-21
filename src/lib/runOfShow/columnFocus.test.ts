import { describe, expect, it } from "vitest";
import {
  dropSlotRange,
  dropSteps,
  focusOrder,
  isMovableColumn,
  rowMatchesFocus,
} from "./columnFocus";

const col = (key: string, kind = "cell") => ({ key, kind });
const COLS = [
  col("time", "time"),
  col("duration", "duration"),
  col("title", "title"),
  col("artists", "artists"),
  col("pa"),
  col("lights"),
  col("video"),
];
const keys = (cs: { key: string }[]) => cs.map((c) => c.key);

describe("focusOrder", () => {
  it("leaves the order alone for All or an unknown key", () => {
    expect(keys(focusOrder(COLS, null))).toEqual(keys(COLS));
    expect(keys(focusOrder(COLS, "gone"))).toEqual(keys(COLS));
  });

  it("moves the focused column right after Title", () => {
    expect(keys(focusOrder(COLS, "lights"))).toEqual([
      "time",
      "duration",
      "title",
      "lights",
      "artists",
      "pa",
      "video",
    ]);
  });

  it("puts it first when Title is not shown", () => {
    const noTitle = COLS.filter((c) => c.key !== "title");
    expect(keys(focusOrder(noTitle, "video"))[0]).toBe("video");
  });
});

describe("rowMatchesFocus", () => {
  const row = { cells: { lights: "Spots", pa: "  " }, artists: [] as unknown[] };
  it("matches every row for All", () => {
    expect(rowMatchesFocus(row, null)).toBe(true);
  });
  it("needs text in the focused column", () => {
    expect(rowMatchesFocus(row, "lights")).toBe(true);
    expect(rowMatchesFocus(row, "pa")).toBe(false);
    expect(rowMatchesFocus(row, "video")).toBe(false);
  });
  it("needs linked people for the Artists column", () => {
    expect(rowMatchesFocus(row, "artists")).toBe(false);
    expect(rowMatchesFocus({ ...row, artists: [{}] }, "artists")).toBe(true);
  });
});

describe("isMovableColumn", () => {
  it("keeps Time, Length and Title in place", () => {
    expect(COLS.filter(isMovableColumn).map((c) => c.key)).toEqual(["artists", "pa", "lights", "video"]);
  });
});

describe("dropSteps", () => {
  const order = ["a", "b", "c", "d"];
  it("counts one step per neighbour passed, signed by direction", () => {
    expect(dropSteps(order, "b", "d")).toBe(1);
    expect(dropSteps(order, "b", null)).toBe(2);
    expect(dropSteps(order, "d", "a")).toBe(-3);
    expect(dropSteps(order, "c", "b")).toBe(-1);
  });
  it("is zero when the column lands where it is", () => {
    expect(dropSteps(order, "b", "c")).toBe(0);
    expect(dropSteps(order, "d", null)).toBe(0);
  });
  it("is zero for an unknown key", () => {
    expect(dropSteps(order, "x", "a")).toBe(0);
  });
});

describe("dropSlotRange", () => {
  it("keeps a dragged column after the leading fixed columns", () => {
    // Without "pa": time, duration, title, artists, lights, video. Slots 3 to 6.
    expect(dropSlotRange(COLS, "pa")).toEqual({ min: 3, max: 6 });
  });
  it("allows every slot when no fixed column leads", () => {
    expect(dropSlotRange([col("a"), col("b"), col("title", "title")], "a")).toEqual({ min: 0, max: 2 });
  });
});
