import { describe, it, expect } from "vitest";
import {
  normalizeVenue,
  suggestCopySource,
  sortCopySources,
  type RunOfShowCopySource,
} from "./copySource";

const src = (over: Partial<RunOfShowCopySource> & { showDateId: string }): RunOfShowCopySource => ({
  sheetId: `sheet-${over.showDateId}`,
  date: "2026-01-01",
  venue: "Tempodrom, Halle 2",
  rowCount: 3,
  ...over,
});
const target = { showDateId: "t", date: "2026-06-10", venue: "Tempodrom, Halle 2" };

describe("normalizeVenue", () => {
  it("trims, lowercases and collapses whitespace", () => {
    expect(normalizeVenue("  Tempodrom,  Halle 2 ")).toBe("tempodrom, halle 2");
  });
  it("turns null and blank into null", () => {
    expect(normalizeVenue(null)).toBeNull();
    expect(normalizeVenue("   ")).toBeNull();
  });
});

describe("suggestCopySource", () => {
  it("matches despite case, double spaces and surrounding spaces", () => {
    const s = src({ showDateId: "a", venue: " tempodrom,   HALLE 2 " });
    expect(suggestCopySource([s], target)).toBe(s);
  });
  it("never suggests a later date or the same date", () => {
    expect(suggestCopySource([src({ showDateId: "a", date: "2026-07-01" })], target)).toBeNull();
    expect(suggestCopySource([src({ showDateId: "a", date: "2026-06-10" })], target)).toBeNull();
  });
  it("picks the latest of two earlier matches", () => {
    const old = src({ showDateId: "a", date: "2026-02-01" });
    const recent = src({ showDateId: "b", date: "2026-04-01" });
    expect(suggestCopySource([old, recent], target)).toBe(recent);
  });
  it("skips zero-row sources and a different venue", () => {
    const empty = src({ showDateId: "a", date: "2026-05-01", rowCount: 0 });
    const other = src({ showDateId: "b", date: "2026-05-02", venue: "Elsewhere" });
    const ok = src({ showDateId: "c", date: "2026-03-01" });
    expect(suggestCopySource([empty, other, ok], target)).toBe(ok);
  });
  it("excludes the target sheet", () => {
    expect(suggestCopySource([src({ showDateId: "t", date: "2026-01-01" })], target)).toBeNull();
  });
  it("never suggests with a null venue on either side", () => {
    expect(suggestCopySource([src({ showDateId: "a", venue: null })], { ...target, venue: null })).toBeNull();
    expect(suggestCopySource([src({ showDateId: "a", venue: null })], target)).toBeNull();
    expect(suggestCopySource([src({ showDateId: "a" })], { ...target, venue: null })).toBeNull();
  });
});

describe("sortCopySources", () => {
  it("drops the target and zero-row sheets and sorts newest first", () => {
    const a = src({ showDateId: "a", date: "2026-02-01", venue: null });
    const b = src({ showDateId: "b", date: "2026-08-01" });
    const z = src({ showDateId: "z", rowCount: 0 });
    const t = src({ showDateId: "t" });
    expect(sortCopySources([a, z, t, b], "t")).toEqual([b, a]);
  });
});
