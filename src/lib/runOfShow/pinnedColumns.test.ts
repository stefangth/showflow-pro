import { describe, expect, it } from "vitest";
import { pinnedLefts } from "./pinnedColumns";

const col = (key: string, kind: string, width: number) => ({ key, kind, width }) as const;

describe("pinnedLefts", () => {
  it("pins Time, Length and Title past the lead gutter", () => {
    const cols = [col("time", "time", 80), col("duration", "duration", 96), col("title", "title", 288), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 56)]).toEqual([
      ["time", 56],
      ["duration", 136],
      ["title", 232],
    ]);
  });

  it("skips a hidden Time and pins Length and Title", () => {
    const cols = [col("duration", "duration", 96), col("title", "title", 288), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 0)]).toEqual([
      ["duration", 0],
      ["title", 96],
    ]);
  });

  it("lets a column placed between them slide under the pinned ones", () => {
    const cols = [col("time", "time", 80), col("notes", "cell", 160), col("title", "title", 288), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 0)]).toEqual([
      ["time", 0],
      ["title", 80],
    ]);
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

  it("pins Length alone when Time and Title are both hidden", () => {
    const cols = [col("duration", "duration", 96), col("a", "cell", 160)];
    expect([...pinnedLefts(cols, 56)]).toEqual([["duration", 56]]);
  });

  it("pins nothing when no pinnable column is shown", () => {
    const cols = [col("artists", "artists", 192), col("a", "cell", 160)];
    expect(pinnedLefts(cols, 56).size).toBe(0);
  });
});
