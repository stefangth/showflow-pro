import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { RunOfShowArtistChips } from "./RunOfShowArtistChips";

const cast = (n: number, notBooked: string[] = []) =>
  Array.from({ length: n }, (_, i) => ({
    artistId: `a${i + 1}`,
    name: `Artist ${i + 1}`,
    stillBooked: !notBooked.includes(`a${i + 1}`),
  }));

describe("RunOfShowArtistChips compact", () => {
  it("spells out two names and folds the rest into +N", () => {
    renderWithProviders(<RunOfShowArtistChips artists={cast(5)} compact />);
    expect(screen.getByText("Artist 1, Artist 2")).toBeInTheDocument();
    expect(screen.getByText("+3")).toBeInTheDocument();
    expect(screen.queryByText("Artist 3")).not.toBeInTheDocument();
  });

  it("names everyone on the +N button for assistive tech", () => {
    renderWithProviders(<RunOfShowArtistChips artists={cast(3)} compact />);
    const more = screen.getByRole("button");
    expect(more).toHaveAccessibleName(/3 .*Artist 1, Artist 2, Artist 3/);
  });

  it("has no +N chip for two names or fewer", () => {
    renderWithProviders(<RunOfShowArtistChips artists={cast(2)} compact />);
    expect(screen.getByText("Artist 1, Artist 2")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the risk chip for a spelled out name no longer booked", () => {
    renderWithProviders(<RunOfShowArtistChips artists={cast(2, ["a2"])} compact />);
    expect(screen.getByText("Not booked on this date")).toBeInTheDocument();
  });

  it("wraps every name in the full (read) layout", () => {
    renderWithProviders(<RunOfShowArtistChips artists={cast(4)} />);
    expect(screen.getByText("Artist 4")).toBeInTheDocument();
    expect(screen.queryByText("+2")).not.toBeInTheDocument();
  });
});
