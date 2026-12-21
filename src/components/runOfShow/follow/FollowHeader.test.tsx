import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import { FollowHeader } from "./FollowHeader";
import { LIVE, NOW, PLANNED_END, ROWS } from "./fixtures";

/** The innermost element whose whole text is `text` (text split across Metric spans included). */
function byText(text: string): HTMLElement {
  return screen.getByText((_, el) => {
    if (!el || el.textContent?.trim() !== text) return false;
    return Array.from(el.children).every((c) => c.textContent?.trim() !== text);
  });
}

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] }));
afterEach(() => vi.useRealTimers());

function setup(extra: Partial<React.ComponentProps<typeof FollowHeader>> = {}) {
  return renderWithProviders(
    <FollowHeader
      variant="tab"
      live={LIVE}
      rows={ROWS}
      plannedEndMs={PLANNED_END}
      nowMs={NOW}
      venueZone="Europe/Berlin"
      viewerZone="Europe/Berlin"
      {...extra}
    />,
  );
}

describe("FollowHeader", () => {
  it("tab: shows the Live pill, the title, the countdown, the pace and the actions", () => {
    setup({ actions: <button type="button">Open timer</button> });
    const pill = screen.getByText("Live").closest("[class*='bg-']")!;
    expect(pill.className).toContain(TONES.accent.bg);
    const title = screen.getByText("Aerial duet");
    expect(title).toHaveAttribute("aria-live", "polite");
    expect(title.className).not.toContain("sr-only");
    expect(byText("2:14 left")).toBeInTheDocument();
    expect(byText("2:14").className).toContain("tabular-nums");
    const pace = byText("1:20 behind plan").closest("[class*='bg-']")!;
    expect(pace.className).toContain(TONES.waiting.bg);
    expect(screen.getByRole("button", { name: "Open timer" })).toBeInTheDocument();
  });

  it("tab: shows no end time and no zone lines", () => {
    setup({ viewerZone: "America/New_York" });
    expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Berlin time/)).not.toBeInTheDocument();
    expect(screen.queryByText(/your time/)).not.toBeInTheDocument();
  });

  it("page: shows the Live pill, the pace and the end time at the caption size", () => {
    setup({ variant: "page" });
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(byText("1:20 behind plan")).toBeInTheDocument();
    const ends = byText("Ends about 21:46");
    expect(ends.className).toContain("text-caption");
    expect(byText("21:46").className).toContain("tabular-nums");
    expect(screen.queryByText(/your time/)).not.toBeInTheDocument();
  });

  it("page: shows no visible title, no countdown and no actions, but announces the title", () => {
    setup({ variant: "page", actions: <button type="button">Open timer</button> });
    expect(screen.getByText("Aerial duet")).toHaveClass("sr-only");
    expect(screen.getByText("Aerial duet")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
    expect(screen.queryByText("2:14")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open timer" })).not.toBeInTheDocument();
  });

  it("never puts aria-live on the ticking countdown", () => {
    setup();
    expect(byText("2:14 left").closest("[aria-live]")).toBeNull();
  });

  it("page: adds the venue zone and your time when the viewer's zone differs", () => {
    setup({ variant: "page", viewerZone: "America/New_York" });
    expect(screen.getByText(/Berlin time/)).toBeInTheDocument();
    expect(byText("15:46 your time")).toBeInTheDocument();
  });

  it("shows no countdown, pace or end without timing (Decision 11)", () => {
    setup({ variant: "page", live: { ...LIVE, currentStartedAt: null, plannedStartAt: null }, plannedEndMs: null });
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
    expect(screen.queryByText(/behind|ahead|On time/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
  });

  it("shows the Live pill only when the current row is missing", () => {
    setup({ live: { ...LIVE, currentRowId: null } });
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
    expect(screen.queryByText(/behind/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ends about/)).not.toBeInTheDocument();
  });

  it("shows the paused pill in place of Live while paused", () => {
    setup({ live: { ...LIVE, state: "paused", pausedAt: new Date(NOW).toISOString() } });
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(byText("Paused at Aerial duet")).toBeInTheDocument();
    expect(byText("2:14 left")).toBeInTheDocument();
  });

  it("shows only the ended pill once ended", () => {
    const endedAt = new Date(NOW).toISOString();
    setup({ live: { ...LIVE, state: "ended", currentRowId: null, endedAt } });
    expect(screen.queryByText("Live")).not.toBeInTheDocument();
    expect(screen.getByText(/^Ended/)).toBeInTheDocument();
    expect(screen.queryByText(/left/)).not.toBeInTheDocument();
  });
});
