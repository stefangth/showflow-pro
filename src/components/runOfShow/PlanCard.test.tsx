import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { LiveRow } from "@/lib/runOfShow/live";
import type { SectionSpan } from "@/lib/runOfShow/sections";
import { PlanCard } from "./PlanCard";

const rows: LiveRow[] = [
  { id: "a", kind: "item", timed: true, durationSeconds: 3600, title: "A" },
  { id: "b", kind: "item", timed: true, durationSeconds: 3600, title: "B" },
];
const span = (id: string, title: string, seconds: number): SectionSpan => ({
  id,
  title,
  startOffset: 0,
  seconds,
  startClock: "19:30",
  endClock: "20:30",
  itemCount: 1,
  noteCount: 0,
});
const base = {
  anchor: "19:30",
  plannedMinutes: 120,
  rows,
  totalSeconds: 7200,
  delta: { deltaSeconds: 0, state: "on" as const },
  spans: [span("s1", "Pregame", 3600), span("s2", "Game", 3600)],
};
const render = (extra: Partial<React.ComponentProps<typeof PlanCard>> = {}) =>
  renderWithProviders(<PlanCard {...base} {...extra} />);

describe("PlanCard", () => {
  it("reads start to end, the planned length and the timed rows on one line, in the plan face", () => {
    render();
    expect(screen.getByTestId("plan-range")).toHaveTextContent("19:30 to 21:30");
    expect(screen.getByTestId("plan-length")).toHaveTextContent("2:00:00 planned");
    expect(within(screen.getByTestId("plan-range")).getByText("19:30").className).toContain("font-mono");
    expect(screen.getByText(/timed rows/).textContent).toBe("2 timed rows");
    expect(screen.getByText("On plan, rows add up")).toBeInTheDocument();
  });

  it("says over plan in the risk pill", () => {
    render({ delta: { deltaSeconds: 90, state: "over" } });
    expect(screen.getByText(/over plan/).textContent).toBe("1:30 over plan");
  });

  it("shows who can read the sheet with an eye", () => {
    render({ access: { text: "Booked people can read this sheet", readable: true } });
    expect(screen.getByText("Booked people can read this sheet")).toBeInTheDocument();
  });

  it("offers Add start for editors of the date when no start is set", () => {
    const onEditSchedule = vi.fn();
    render({ anchor: null, onEditSchedule });
    fireEvent.click(screen.getByRole("button", { name: "Add start" }));
    expect(onEditSchedule).toHaveBeenCalledWith("session1");
  });

  it("jumps to a section from the spine", () => {
    const onJump = vi.fn();
    render({ onJump });
    fireEvent.click(screen.getByRole("button", { name: "Go to Game" }));
    expect(onJump).toHaveBeenCalledWith("s2");
  });

  it("picks a focus column from a radio group, and All goes back to null", () => {
    const onChange = vi.fn();
    const { rerender } = render({
      focus: { value: null, options: [{ key: "lights", label: "Lights" }], onChange },
    });
    const group = screen.getByRole("radiogroup", { name: "Focus" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Lights" }));
    expect(onChange).toHaveBeenCalledWith("lights");
    rerender(
      <PlanCard {...base} focus={{ value: "lights", options: [{ key: "lights", label: "Lights" }], onChange }} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("has no focus picker without focus (readers)", () => {
    render();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });
});
