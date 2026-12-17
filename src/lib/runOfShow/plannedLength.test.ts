import { describe, expect, it } from "vitest";
import { formatPlannedLength, parsePlannedLength } from "./plannedLength";

describe("parsePlannedLength", () => {
  it.each([
    ["2:00", 120],
    [" 1:30 ", 90],
    ["0:01", 1],
    ["24:00", 1440],
    ["90", 90],
    ["", null],
    ["   ", null],
  ])("reads %j as %j", (input, expected) => {
    expect(parsePlannedLength(input)).toBe(expected);
  });

  it.each(["0:00", "0", "24:01", "1441", "2:60", "2h", "1:5", "-1:00", "abc"])("rejects %j", (input) => {
    expect(parsePlannedLength(input)).toBe("invalid");
  });
});

describe("formatPlannedLength", () => {
  it("formats hours and minutes", () => {
    expect(formatPlannedLength(120)).toBe("2:00");
    expect(formatPlannedLength(95)).toBe("1:35");
    expect(formatPlannedLength(5)).toBe("0:05");
  });
  it("is empty for no length", () => {
    expect(formatPlannedLength(null)).toBe("");
    expect(formatPlannedLength(undefined)).toBe("");
  });
  it("round-trips through parse", () => {
    for (const m of [1, 59, 60, 61, 125, 1440]) expect(parsePlannedLength(formatPlannedLength(m))).toBe(m);
  });
});
