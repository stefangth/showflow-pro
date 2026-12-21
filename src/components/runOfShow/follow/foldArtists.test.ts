import { describe, expect, it } from "vitest";
import { foldArtists } from "./foldArtists";

const a = (artistId: string, name: string) => ({ artistId, name, stillBooked: true });
const ROW = [a("x", "Ensemble 01"), a("me", "Dev Artist"), a("y", "Ensemble 02"), a("z", ""), a("w", "Ensemble 03")];

describe("foldArtists", () => {
  it("names the viewer first as You, then one other, and folds the rest", () => {
    expect(foldArtists(ROW, "me", "You")).toEqual({ names: ["You", "Ensemble 01"], more: 2 });
  });
  it("spells out two others when the viewer is not on the row", () => {
    expect(foldArtists(ROW, "other", "You")).toEqual({ names: ["Ensemble 01", "Dev Artist"], more: 2 });
  });
  it("folds nothing when everyone fits, and drops blank names", () => {
    expect(foldArtists([a("me", ""), a("z", "")], "me", "You")).toEqual({ names: ["You"], more: 0 });
    expect(foldArtists([], "me", "You")).toEqual({ names: [], more: 0 });
  });
});
