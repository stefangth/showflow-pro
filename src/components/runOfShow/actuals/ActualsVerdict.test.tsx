import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { ActualSummary } from "@/lib/runOfShow/actuals";
import { ActualsVerdict } from "./ActualsVerdict";

const base: ActualSummary = {
  startedMs: 0,
  plannedStartMs: 0,
  endedMs: 0,
  plannedEndMs: 0,
  lengthSeconds: 6310,
  plannedLengthSeconds: 6000,
  longest: { title: "Interval", seconds: 270 },
  overCount: 3,
  skippedCount: 1,
};

const verdict = () => screen.getByRole("status");

describe("ActualsVerdict", () => {
  it("says how far over, which row took the most, and the counts, on amber", () => {
    renderWithProviders(<ActualsVerdict summary={base} />);
    expect(verdict().textContent).toBe("Ran 5:10 over plan. Interval took the most. 3 rows ran over, 1 was skipped.");
    expect(verdict().className).toContain(TONES.waiting.bg);
    expect(screen.getByText("5:10").className).toContain("tabular-nums");
    expect(screen.getByText("3").className).toContain("tabular-nums");
  });

  it("is grey when the run came in under plan", () => {
    renderWithProviders(
      <ActualsVerdict summary={{ ...base, lengthSeconds: 5880, longest: null, overCount: 0, skippedCount: 0 }} />,
    );
    expect(verdict().textContent).toBe("Ran 2:00 under plan.");
    expect(verdict().className).not.toContain(TONES.waiting.bg);
  });

  it("says Ran to plan within 10 seconds, and counts skipped rows on their own", () => {
    renderWithProviders(
      <ActualsVerdict summary={{ ...base, lengthSeconds: 6008, longest: null, overCount: 0, skippedCount: 2 }} />,
    );
    expect(verdict().textContent).toBe("Ran to plan. 2 rows were skipped.");
  });

  it("uses the singular for one row", () => {
    renderWithProviders(<ActualsVerdict summary={{ ...base, overCount: 1, skippedCount: 0 }} />);
    expect(verdict().textContent).toContain("1 row ran over.");
  });
});
