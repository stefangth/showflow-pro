import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { PlanStrip } from "./PlanStrip";
import type { LiveRow } from "@/lib/runOfShow/live";
import { TONES } from "@/components/ui/tones";

const row = (i: number, seconds: number): LiveRow => ({
  id: `r${i}`,
  kind: "item",
  timed: true,
  durationSeconds: seconds,
  title: `Row ${i}`,
});
// 24 rows, 2:11:00 in total (7860 s).
const rows = Array.from({ length: 24 }, (_, i) => row(i, i === 0 ? 7860 - 23 * 300 : 300));

const props = {
  anchor: "19:30",
  plannedMinutes: 135,
  rows,
  totalSeconds: 7860,
  delta: { deltaSeconds: -240, state: "under" as const },
};

const render = (extra: Partial<React.ComponentProps<typeof PlanStrip>> = {}) =>
  renderWithProviders(<PlanStrip {...props} {...extra} />);

describe("PlanStrip", () => {
  it("shows the four cells and the pill", () => {
    render();
    expect(screen.getByText("Planned start")).toBeInTheDocument();
    expect(screen.getByText("19:30")).toBeInTheDocument();
    expect(screen.getByText("Planned length")).toBeInTheDocument();
    expect(screen.getByText("2:15:00")).toBeInTheDocument();
    expect(screen.getByText("Planned end")).toBeInTheDocument();
    expect(screen.getByText("21:45")).toBeInTheDocument();
    expect(screen.getByText("Rows").nextElementSibling?.textContent).toBe("24 timed");
    expect(screen.getByText(/under plan/).textContent).toBe("4:00 under plan");
    expect(screen.getByText(/Rows add up to/).textContent).toBe("Rows add up to 2:11:00");
  });

  it("puts every figure in a Metric", () => {
    render();
    for (const figure of ["19:30", "2:15:00", "21:45", "24", "4:00", "2:11:00"]) {
      const el = screen.getByText(figure);
      expect(el.className).toContain("tabular-nums");
    }
  });

  it("uses the confirmed tone under plan and the risk tone over plan", () => {
    const { unmount } = render();
    expect(screen.getByText(/under plan/).closest("[class*='bg-']")?.className).toContain(TONES.confirmed.bg);
    unmount();
    render({ delta: { deltaSeconds: 90, state: "over" } });
    const pill = screen.getByText(/over plan/).closest("[class*='bg-']");
    expect(pill?.className).toContain(TONES.risk.bg);
    expect(pill?.textContent).toBe("1:30 over plan");
  });

  it("says On plan in the confirmed tone", () => {
    render({ delta: { deltaSeconds: 0, state: "on" } });
    expect(screen.getByText("On plan").className).toContain(TONES.confirmed.bg);
  });

  it("shows Not set without an anchor", () => {
    render({ anchor: null });
    expect(screen.getAllByText("Not set")).toHaveLength(2);
    expect(screen.queryByText("21:45")).toBeNull();
  });

  it("shows Not set and No planned length without a planned length", () => {
    render({ plannedMinutes: null, delta: null });
    expect(screen.getByText("Planned length").nextElementSibling?.textContent).toBe("Not set");
    expect(screen.getByText("No planned length")).toBeInTheDocument();
  });

  it("keeps the note for rows left out of timing", () => {
    render({ untimedCount: 2 });
    expect(screen.getByText(/rows not timed/).textContent).toBe("2 rows not timed");
  });

  it("shows no untimed note when every row is timed", () => {
    render();
    expect(screen.queryByText(/not timed/)).toBeNull();
  });
});
