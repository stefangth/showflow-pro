import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { ActualSummary } from "@/lib/runOfShow/actuals";
import { ActualsSummary } from "./ActualsSummary";

// 19:31:05 Berlin on 19 Dec 2026 (CET).
const at = (hms: string) => Date.parse(`2026-12-19T${hms}+01:00`);

const summary: ActualSummary = {
  startedMs: at("19:31:05"),
  plannedStartMs: at("19:30:00"),
  endedMs: at("21:47:12"),
  plannedEndMs: at("21:45:00"),
  lengthSeconds: 2 * 3600 + 16 * 60 + 7,
  plannedLengthSeconds: 2 * 3600 + 15 * 60,
  longest: { title: "Act one main block", seconds: 100 },
  overCount: 3,
  skippedCount: 0,
};

const cell = (label: string) => screen.getByText(label).closest("[data-cell]") as HTMLElement;

describe("ActualsSummary", () => {
  it("shows the four cells with planned sub-lines", () => {
    renderWithProviders(<ActualsSummary summary={summary} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" />);
    const started = cell("Started");
    expect(within(started).getByText("19:31:05")).toBeInTheDocument();
    expect(within(started).getByText("19:30:00")).toBeInTheDocument();
    expect(started.textContent).toContain("planned 19:30:00 · 1:05 late");
    const ended = cell("Ended");
    expect(within(ended).getByText("21:47:12")).toBeInTheDocument();
    expect(ended.textContent).toContain("planned 21:45:00");
    const length = cell("Show length");
    expect(within(length).getByText("2:16:07")).toBeInTheDocument();
    expect(length.textContent).toContain("1:07 over the planned 2:15:00");
    const longest = cell("Longest overrun");
    expect(within(longest).getByText("1:40")).toBeInTheDocument();
    expect(longest.textContent).toContain("Act one main block");
  });

  it("keeps plain planned sub-lines when the run kept to time", () => {
    const onTime = { ...summary, startedMs: summary.plannedStartMs + 5000, lengthSeconds: summary.plannedLengthSeconds - 120 };
    renderWithProviders(<ActualsSummary summary={onTime} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" />);
    expect(cell("Started").querySelector("[data-sub]")?.textContent).toBe("planned 19:30:00");
    expect(cell("Show length").querySelector("[data-sub]")?.textContent).toBe("planned 2:15:00");
  });

  it("says Rehearsal length for a rehearsal run", () => {
    renderWithProviders(<ActualsSummary summary={summary} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" runKind="rehearsal" />);
    expect(within(cell("Rehearsal length")).getByText("2:16:07")).toBeInTheDocument();
    expect(screen.queryByText("Show length")).toBeNull();
  });

  it("keeps the big values neutral, only the length overrun is amber, and every number is a Metric", () => {
    renderWithProviders(<ActualsSummary summary={summary} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" />);
    for (const text of ["19:31:05", "21:47:12", "2:16:07", "1:40"]) {
      const cls = screen.getByText(text).className;
      for (const tone of [TONES.waiting.fg, TONES.risk.fg, TONES.confirmed.fg]) expect(cls).not.toContain(tone);
    }
    expect(within(cell("Show length")).getByText("1:07").className).toContain(TONES.waiting.fg);
    for (const text of ["19:31:05", "21:47:12", "2:16:07", "1:40", "19:30:00", "21:45:00", "2:15:00"]) {
      expect(screen.getAllByText(text)[0].className).toContain("tabular-nums");
    }
  });

  it("shows None with no sub-line when no row ran long (approval item D)", () => {
    renderWithProviders(
      <ActualsSummary summary={{ ...summary, longest: null }} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" />,
    );
    const longest = cell("Longest overrun");
    expect(within(longest).getByText("None")).toBeInTheDocument();
    expect(within(longest).getByText("None").className).toContain("text-2xl");
    expect(longest.querySelector("[data-sub]")?.textContent ?? "").toBe("");
  });

  it("adds your time only when the viewer zone differs", () => {
    const { unmount } = renderWithProviders(
      <ActualsSummary summary={summary} venueZone="Europe/Berlin" viewerZone="Europe/Berlin" />,
    );
    expect(screen.queryByText(/your time/)).toBeNull();
    unmount();
    renderWithProviders(<ActualsSummary summary={summary} venueZone="Europe/Berlin" viewerZone="America/New_York" />);
    expect(screen.queryByText(/Berlin time/)).toBeNull();
    expect(within(cell("Ended")).getByText(/your time/).textContent).toContain("15:47:12");
    expect(within(cell("Started")).getByText(/your time/).textContent).toContain("13:31:05");
  });
});
