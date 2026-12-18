import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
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
  /** The label sits under its value (Stefan, 2026-12-17). */
  const valueAbove = (label: string) => screen.getByText(label).previousElementSibling?.textContent;

  it("leads each cell with its value, the label under it", () => {
    render();
    expect(valueAbove("Planned start")).toBe("19:30");
    expect(valueAbove("Planned length")).toBe("2:15:00");
    expect(valueAbove("Planned end")).toBe("21:45");
    expect(valueAbove("Timed rows")).toBe("24");
    expect(screen.getByText(/rows add up/i).textContent).toBe("4:00 under plan · Rows add up");
    expect(screen.getByText("2:11:00")).toBeInTheDocument();
  });

  it("sets every value in the plan face: mono with tabular figures", () => {
    render();
    for (const figure of ["19:30", "2:15:00", "21:45", "24", "2:11:00"]) {
      const el = screen.getByText(figure);
      expect(el.className).toContain("tabular-nums");
      expect(el.className).toContain("font-mono");
    }
  });

  it("colours the total and its note green under plan and red over plan", () => {
    const { unmount } = render();
    expect(screen.getByText("2:11:00").className).toContain(TONES.confirmed.fg);
    expect(screen.getByText(/under plan/).closest("span")?.className).toContain(TONES.confirmed.fg);
    unmount();
    render({ delta: { deltaSeconds: 90, state: "over" } });
    expect(screen.getByText("2:11:00").className).toContain(TONES.risk.fg);
    expect(screen.getByText(/over plan/).textContent).toBe("1:30 over plan");
  });

  it("says On plan in green", () => {
    render({ delta: { deltaSeconds: 0, state: "on" } });
    expect(screen.getByText("On plan").className).toContain(TONES.confirmed.fg);
  });

  it("says there is no plan to compare without a planned length", () => {
    render({ plannedMinutes: null, delta: null });
    expect(screen.getByText(/rows add up/i).textContent).toBe("Rows add up · no plan to compare");
  });

  describe("empty values", () => {
    it("are faint placeholders that read as Not set for people who cannot edit", () => {
      render({ anchor: null, plannedMinutes: null, delta: null });
      expect(screen.getAllByText("Not set")).toHaveLength(3);
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("become Add start and Add length for editors, each opening its own field", () => {
      const onEditSchedule = vi.fn();
      render({ anchor: null, plannedMinutes: null, delta: null, onEditSchedule });
      fireEvent.click(screen.getByRole("button", { name: "Add start" }));
      fireEvent.click(screen.getByRole("button", { name: "Add length" }));
      expect(onEditSchedule.mock.calls).toEqual([["session1"], ["plannedLength"]]);
      // The end is worked out, so it never asks for input itself.
      expect(valueAbove("Planned end")).toBe("Needs a start time");
    });

    it("show values, not actions, when they are set", () => {
      render({ onEditSchedule: vi.fn() });
      expect(screen.queryByRole("button")).toBeNull();
    });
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
