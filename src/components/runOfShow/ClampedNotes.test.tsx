import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { ClampedNotes } from "./ClampedNotes";

const LONG = "Haze on\nSpot SR\nBlue wash\nConfetti on the last chord";

function setup(fits: boolean) {
  // jsdom lays nothing out: fake the measured heights of the clamped cell.
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(fits ? 60 : 96);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
  renderWithProviders(<ClampedNotes value={LONG} ariaLabel="Notes, row 4" onCommit={vi.fn()} pos={{ row: 3, col: 2 }} />);
  return screen.getByRole("button", { name: "Notes, row 4" });
}

/** Runs the measuring frame. */
async function measure() {
  await act(async () => {
    await new Promise((r) => requestAnimationFrame(() => r(null)));
  });
}

afterEach(() => vi.restoreAllMocks());

describe("ClampedNotes", () => {
  it("clamps the note to three lines and offers no toggle when it fits", async () => {
    const cell = setup(true);
    await measure();
    expect(cell.className).toContain("line-clamp-3");
    expect(screen.queryByRole("button", { name: "Read all" })).not.toBeInTheDocument();
  });

  it("offers Read all when the note is cut, and Read less once open", async () => {
    const cell = setup(false);
    await measure();
    const toggle = screen.getByRole("button", { name: "Read all" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(cell.className).not.toContain("line-clamp-3");
    const less = screen.getByRole("button", { name: "Read less" });
    expect(less).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(less);
    expect(cell.className).toContain("line-clamp-3");
  });

  it("still edits like any other cell", () => {
    const cell = setup(true);
    fireEvent.click(cell);
    expect(screen.getByRole("textbox", { name: "Notes, row 4" })).toBeInTheDocument();
  });
});
