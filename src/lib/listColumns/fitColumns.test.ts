import { describe, it, expect } from "vitest";
import { fitColumns, type ListColumn } from "./fitColumns";

// The Productions numbers: all six columns plus the fixed parts need 920 px.
const COLUMNS: ListColumn[] = [
  { id: "first", label: "Name", minWidth: 180 },
  { id: "sub", label: "Sub-program", minWidth: 160, autoHide: 2, foldInto: "first" },
  { id: "cat", label: "Category", minWidth: 140, autoHide: 1 },
  { id: "slots", label: "Slots", minWidth: 90 },
  { id: "dates", label: "Dates", minWidth: 90 },
  { id: "status", label: "Status", minWidth: 110 },
];
const FIXED = 150;

describe("fitColumns", () => {
  it("never hides a column without an autoHide order; the list scrolls instead", () => {
    // 150 fixed + 180 first + 90 + 90 + 110 = 620 once both autoHide columns are gone.
    const fit = fitColumns(COLUMNS, 400, {}, FIXED);
    expect(fit.hiddenToFit).toEqual(["cat", "sub"]);
    expect(fit.shown).toEqual(["first", "slots", "dates", "status"]);
    expect(fit.overflow).toBe(true);
  });

  it("fits everything at 1200", () => {
    const fit = fitColumns(COLUMNS, 1200, {}, FIXED);
    expect(fit.shown).toEqual(["first", "sub", "cat", "slots", "dates", "status"]);
    expect(fit.hiddenToFit).toEqual([]);
    expect(fit.folded).toEqual([]);
    expect(fit.overflow).toBe(false);
  });

  it("drops category first at 900", () => {
    const fit = fitColumns(COLUMNS, 900, {}, FIXED);
    expect(fit.shown).not.toContain("cat");
    expect(fit.hiddenToFit).toEqual(["cat"]);
    expect(fit.folded).toEqual([]);
    expect(fit.overflow).toBe(false);
  });

  it("then folds sub-program at 760", () => {
    const fit = fitColumns(COLUMNS, 760, {}, FIXED);
    expect(fit.shown).toEqual(["first", "slots", "dates", "status"]);
    expect(fit.hiddenToFit).toEqual(["cat", "sub"]);
    expect(fit.folded).toEqual(["sub"]);
    expect(fit.overflow).toBe(false);
  });

  it("ticked column never auto-hides", () => {
    const fit = fitColumns(COLUMNS, 700, { cat: true }, FIXED);
    expect(fit.shown).toContain("cat");
    expect(fit.folded).toEqual(["sub"]);
    expect(fit.overflow).toBe(true);
  });

  it("unticked column is not hidden to fit", () => {
    const fit = fitColumns(COLUMNS, 1200, { cat: false }, FIXED);
    expect(fit.shown).not.toContain("cat");
    expect(fit.hiddenToFit).not.toContain("cat");
  });

  it("very narrow 300", () => {
    const fit = fitColumns(COLUMNS, 300, {}, FIXED);
    expect(fit.shown).toEqual(["first", "slots", "dates", "status"]);
    expect(fit.overflow).toBe(true);
  });

  it("first column ignores a false choice", () => {
    const fit = fitColumns(COLUMNS, 1200, { first: false }, FIXED);
    expect(fit.shown[0]).toBe("first");
  });

  it("unknown ids are ignored", () => {
    expect(fitColumns(COLUMNS, 760, { gone: true }, FIXED)).toEqual(fitColumns(COLUMNS, 760, {}, FIXED));
  });
});
