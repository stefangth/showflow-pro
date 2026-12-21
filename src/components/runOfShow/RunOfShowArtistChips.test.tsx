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

describe("RunOfShowArtistChips full layout", () => {
  it("sets each name as a chip with its initials", () => {
    renderWithProviders(<RunOfShowArtistChips artists={[{ artistId: "m", name: "Marcus Bell", stillBooked: true }]} />);
    const chip = document.querySelector('[data-artist-chip="m"]')!;
    expect(chip).toHaveTextContent("MBMarcus Bell");
    expect(chip.className).toMatch(/bg-well-tint/);
  });

  it("fills the chip of the person in focus and labels the viewer's own chip You", () => {
    renderWithProviders(
      <RunOfShowArtistChips
        artists={[
          { artistId: "m", name: "Marcus Bell", stillBooked: true },
          { artistId: "j", name: "Jordan Reyes", stillBooked: true },
        ]}
        focusId="m"
        youId="m"
      />,
    );
    const mine = document.querySelector('[data-artist-chip="m"]')!;
    expect(mine).toHaveAttribute("data-focused", "true");
    expect(mine.className).toMatch(/bg-primary/);
    expect(mine).toHaveTextContent("You");
    expect(document.querySelector('[data-artist-chip="j"]')).not.toHaveAttribute("data-focused");
  });

  it("keeps the not booked chip and skips a name hidden from the reader", () => {
    renderWithProviders(
      <RunOfShowArtistChips
        artists={[
          { artistId: "a", name: "Ada", stillBooked: false },
          { artistId: "h", name: "", stillBooked: true },
        ]}
      />,
    );
    expect(screen.getByText("Not booked on this date")).toBeInTheDocument();
    expect(document.querySelector('[data-artist-chip="h"]')).toBeNull();
  });
});
