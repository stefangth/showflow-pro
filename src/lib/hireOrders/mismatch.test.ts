import { describe, it, expect } from "vitest";
import { orderMismatches } from "./mismatch";
import type { OrderData } from "./types";

const data: OrderData = {
  artist_name: { value: "Lena Hoffmann", source: "showflow" },
  venue: { value: "Halle 3", source: "manual" },
  date: { value: "2027-03-14", source: "showflow" },
};
const same = { artistName: "Lena Hoffmann", venue: "Halle 3", date: "2027-03-14" };

describe("orderMismatches", () => {
  it("is empty when everything matches", () => {
    expect(orderMismatches(data, same)).toEqual([]);
  });
  it("reports a differing venue with both values", () => {
    expect(orderMismatches(data, { ...same, venue: "Theater am Park" })).toEqual([
      { key: "venue", orderValue: "Halle 3", linkedValue: "Theater am Park" },
    ]);
  });
  it("ignores surrounding spaces", () => {
    expect(orderMismatches({ ...data, venue: { value: " Halle 3 ", source: "manual" } }, same)).toEqual([]);
  });
  it("skips a key when the linked value is missing", () => {
    expect(orderMismatches(data, { ...same, venue: null })).toEqual([]);
    expect(orderMismatches(data, { ...same, venue: "" })).toEqual([]);
  });
  it("skips a key when the order value is empty", () => {
    expect(orderMismatches({ ...data, venue: { value: "", source: "manual" } }, { ...same, venue: "X" })).toEqual([]);
  });
  it("does not compare a date that is not YYYY-MM-DD", () => {
    const typed = { ...data, date: { value: "14.03.2027", source: "manual" as const } };
    expect(orderMismatches(typed, same)).toEqual([]);
  });
  it("still reports two different YYYY-MM-DD dates", () => {
    expect(orderMismatches(data, { ...same, date: "2027-03-15" })).toEqual([
      { key: "date", orderValue: "2027-03-14", linkedValue: "2027-03-15" },
    ]);
  });
  it("lists all three in key order", () => {
    const r = orderMismatches(data, { artistName: "A", venue: "B", date: "2027-01-01" });
    expect(r.map((m) => m.key)).toEqual(["artist_name", "venue", "date"]);
  });
});
