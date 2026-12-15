import { describe, it, expect } from "vitest";
import type { RunOfShowColumn } from "@/data/runOfShow";
import { addColumn, moveColumn, newColumnKey, removeColumn } from "./columns";

const col = (key: string, visible = true): RunOfShowColumn => ({
  key,
  label: key,
  width: 160,
  visible,
});
const many = (n: number) => Array.from({ length: n }, (_, i) => col(`c${i}`));

describe("newColumnKey", () => {
  it("is col_ plus 8 lowercase alphanumerics", () => {
    expect(newColumnKey([])).toMatch(/^col_[a-z0-9]{8}$/);
  });
  it("avoids existing keys", () => {
    const keys = new Set<string>();
    let cols: RunOfShowColumn[] = [];
    for (let i = 0; i < 50; i++) {
      const k = newColumnKey(cols);
      expect(keys.has(k)).toBe(false);
      keys.add(k);
      cols = [...cols, col(k)];
    }
  });
});

describe("addColumn", () => {
  it("appends a visible 160px column with the trimmed label", () => {
    const next = addColumn([col("a")], "  Pyro ");
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ label: "Pyro", width: 160, visible: true });
    expect(next[1].key).toMatch(/^col_[a-z0-9]{8}$/);
  });
  it("throws at 12 columns", () => {
    expect(() => addColumn(many(12), "x")).toThrow();
  });
});

describe("moveColumn", () => {
  it("swaps with the neighbour", () => {
    expect(moveColumn(many(3), "c1", -1).map((c) => c.key)).toEqual(["c1", "c0", "c2"]);
    expect(moveColumn(many(3), "c1", 1).map((c) => c.key)).toEqual(["c0", "c2", "c1"]);
  });
  it("skips hidden columns and stays put at the edges", () => {
    const cols = [col("a"), col("b", false), col("c")];
    expect(moveColumn(cols, "c", -1).map((c) => c.key)).toEqual(["c", "b", "a"]);
    expect(moveColumn(cols, "a", -1)).toEqual(cols);
    expect(moveColumn(cols, "zzz", 1)).toEqual(cols);
  });
});

describe("removeColumn", () => {
  it("drops the column by key", () => {
    expect(removeColumn(many(3), "c1").map((c) => c.key)).toEqual(["c0", "c2"]);
  });
});
