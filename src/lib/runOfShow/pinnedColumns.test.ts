import { describe, expect, it } from "vitest";
import { pinnedLefts } from "./pinnedColumns";

const col = (key: string, kind: string, width: number) => ({ key, kind, width }) as const;

describe("pinnedLefts", () => {
  it("pins Time and Title past the lead gutter, with Length between them left to slide under", () => {
    const cols = [col("time", "time", 80), col("duration", "duration", 96), col("title", "title", 288), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 56)]).toEqual([
      ["time", 56],
      ["title", 136],
    ]);
  });

  it("pins Title alone when Time is hidden", () => {
    const cols = [col("duration", "duration", 96), col("title", "title", 288), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 0)]).toEqual([["title", 0]]);
  });

  it("follows the sheet's order when Title comes first", () => {
    const cols = [col("title", "title", 288), col("notes", "cell", 160), col("time", "time", 80)];
    expect([...pinnedLefts(cols, 0)]).toEqual([
      ["title", 0],
      ["time", 288],
    ]);
  });

  it("pins nothing when no other column is left to scroll", () => {
    const cols = [col("time", "time", 80), col("title", "title", 288)];
    expect(pinnedLefts(cols, 56).size).toBe(0);
  });

  it("pins nothing when Time and Title are both hidden", () => {
    const cols = [col("duration", "duration", 96), col("a", "cell", 160)];
    expect(pinnedLefts(cols, 56).size).toBe(0);
  });
});
