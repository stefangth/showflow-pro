import { describe, it, expect } from "vitest";
import { summarizePreview, type SeasonPlan, type ArtistListPreview } from "./preview";

const plan: SeasonPlan = {
  rowsRead: 5,
  shows: [
    { key: "a|x", program: "A", subProgram: "X", showId: "s1", dateCount: 2 },
    { key: "b|y", program: "B", subProgram: "Y", showId: null, dateCount: 1 },
  ],
  cities: [
    { key: "berlin", name: "Berlin", cityId: "c1" },
    { key: "wien", name: "Wien", cityId: null },
    { key: "graz", name: "Graz", cityId: null },
  ],
  venues: ["Hall", "Arena"],
  rows: [],
  skips: [{ rowIndex: 4, code: "past_date", value: "2020-01-01" }],
  newDates: 2,
  updatedDates: 1,
};

describe("summarizePreview", () => {
  it("counts new vs existing shows and cities", () => {
    const s = summarizePreview(plan, null);
    expect(s.shows).toEqual({ total: 2, new: 1 });
    expect(s.cities).toEqual({ total: 3, new: 2 });
    expect(s.dates).toBe(3);
    expect(s.venues).toBe(2);
    expect(s.skips).toBe(plan.skips);
  });

  it("hides the artist tile when artists is null", () => {
    expect(summarizePreview(plan, null).artists).toBeNull();
  });

  it("reports artists total and already here", () => {
    const a: ArtistListPreview = { newCount: 3, alreadyHere: 2, errors: 1, rows: [] };
    expect(summarizePreview(plan, a).artists).toEqual({ total: 5, alreadyHere: 2 });
  });
});
