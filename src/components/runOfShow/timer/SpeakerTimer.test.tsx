import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { TimerFace } from "@/lib/runOfShow/timer";
import { SpeakerTimer } from "./SpeakerTimer";

// 20:03:16 in Berlin (CET, UTC+1) on the show day.
const NOW = Date.parse("2026-12-16T19:03:16Z");
const BERLIN = "Europe/Berlin";

const BASE: TimerFace = {
  phase: "running",
  title: "Aerial duet",
  clockSeconds: 134,
  progress: 0.5,
  nextTitle: "Act one main block",
  pace: { state: "behind", seconds: 80 },
  startsAtMs: null,
  endedAtMs: null,
};

function setup(face: Partial<TimerFace> = {}, opts: { viewerZone?: string; reconnecting?: boolean } = {}) {
  renderWithProviders(
    <SpeakerTimer
      showTitle="Moonlight Revue"
      face={{ ...BASE, ...face }}
      nowMs={NOW}
      venueZone={BERLIN}
      viewerZone={opts.viewerZone ?? BERLIN}
      reconnecting={opts.reconnecting}
    />,
  );
  return screen.getByRole("timer", { name: "Speaker timer" });
}

/** The countdown: the timer-sized Metric. */
const countdown = (root: HTMLElement) => root.querySelector(".text-timer") as HTMLElement | null;

describe("SpeakerTimer", () => {
  it("running: show, venue clock, title, countdown, progress, next and pace", () => {
    const root = setup();
    expect(root).toHaveTextContent("Moonlight Revue");
    expect(within(root).getByText("20:03:16")).toBeInTheDocument();
    expect(within(root).getByText("Aerial duet")).toBeInTheDocument();
    const clock = countdown(root)!;
    expect(clock).toHaveTextContent("2:14");
    expect(clock.className).toContain("tabular-nums");
    expect(clock.className).toContain("text-accent-50");
    const bar = within(root).getByRole("progressbar");
    expect(Number(bar.getAttribute("aria-valuenow"))).toBeCloseTo(50, 0);
    expect(root).toHaveTextContent("Next: Act one main block");
    const pace = within(root).getByText("1:20").closest("[class*='bg-']")!;
    expect(pace).toHaveTextContent("1:20 behind plan");
    expect(pace.className).toContain(TONES.waiting.fg);
    // No tag and no ring while running.
    expect(root.className).toContain("bg-accent-900");
    expect(root.className).toContain("text-accent-50");
    expect(root.className).not.toContain("ring-4");
    expect(within(root).queryByText("Wrap up")).not.toBeInTheDocument();
  });

  it("the countdown is not a live region", () => {
    const root = setup();
    expect(root.getAttribute("aria-live")).toBeNull();
    expect(countdown(root)!.closest("[aria-live]")).toBeNull();
  });

  it("last minute: Wrap up, countdown and ring in the waiting tone", () => {
    const root = setup({ phase: "lastMinute", clockSeconds: 42 });
    expect(within(root).getByText("Wrap up")).toBeInTheDocument();
    expect(within(root).getByText("Wrap up").closest("[class*='bg-']")!.className).toContain(TONES.waiting.bg);
    expect(countdown(root)).toHaveTextContent("0:42");
    expect(countdown(root)!.className).toContain(TONES.waiting.fg);
    expect(root.className).toContain("ring-4");
    expect(root.className).toContain("ring-inset");
    expect(root.className).toContain(TONES.waiting.ring);
  });

  it("over time: Over time, +1:05, countdown and ring in the risk tone", () => {
    const root = setup({ phase: "over", clockSeconds: 65 });
    expect(within(root).getByText("Over time").closest("[class*='bg-']")!.className).toContain(TONES.risk.bg);
    expect(countdown(root)).toHaveTextContent("+1:05");
    expect(countdown(root)!.className).toContain(TONES.risk.fg);
    expect(root.className).toContain(TONES.risk.ring);
    expect(root).toHaveTextContent("Next: Act one main block");
  });

  it("paused: Paused, muted countdown, Waiting for the caller, no pace, no ring", () => {
    const root = setup({ phase: "paused" });
    expect(within(root).getByText("Paused").closest("[class*='bg-']")!.className).toContain(TONES.waiting.bg);
    expect(countdown(root)).toHaveTextContent("2:14");
    expect(countdown(root)!.className).toContain("text-accent-200");
    expect(root).toHaveTextContent("Waiting for the caller");
    expect(root).not.toHaveTextContent("behind");
    expect(root.className).not.toContain("ring-4");
  });

  it("before the show: Starts at 19:30, first title, time to the start", () => {
    const root = setup({
      phase: "before",
      title: "Walk in music",
      clockSeconds: 760,
      progress: null,
      nextTitle: "Opening number",
      pace: null,
      startsAtMs: Date.parse("2026-12-16T18:30:00Z"),
    });
    expect(root).toHaveTextContent("Starts at 19:30");
    expect(within(root).getByText("19:30").className).toContain("tabular-nums");
    expect(within(root).getByText("Walk in music")).toBeInTheDocument();
    expect(countdown(root)).toHaveTextContent("12:40");
    expect(root).toHaveTextContent("Counting down to the planned start");
    expect(root).not.toHaveTextContent("Next:");
    expect(within(root).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("idle with no countdown target (item B): show, first title, Not live yet, no countdown", () => {
    const root = setup({ phase: "idle", title: "Walk in music", clockSeconds: null, progress: null, nextTitle: null, pace: null });
    expect(root).toHaveTextContent("Moonlight Revue");
    expect(within(root).getByText("Walk in music")).toBeInTheDocument();
    expect(within(root).getByText("Not live yet").closest("[class*='bg-']")!.className).toContain(TONES.neutral.bg);
    expect(countdown(root)).toBeNull();
    expect(within(root).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("ended (item C): Ended, the clock shows the end time in the venue zone, no countdown", () => {
    const root = setup({
      phase: "ended",
      title: null,
      clockSeconds: null,
      progress: null,
      nextTitle: null,
      pace: null,
      endedAtMs: Date.parse("2026-12-16T21:10:00Z"),
    });
    expect(within(root).getByText("Ended").closest("[class*='bg-']")!.className).toContain(TONES.neutral.bg);
    expect(countdown(root)).toHaveTextContent(/^22:10$/);
    expect(countdown(root)!.className).toContain("text-accent-200");
    expect(root).not.toHaveTextContent("Next:");
    expect(within(root).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("hidden titles: no title and no Next line", () => {
    const root = setup({ title: null, nextTitle: null });
    expect(within(root).queryByText("Aerial duet")).not.toBeInTheDocument();
    expect(root).not.toHaveTextContent("Next:");
    expect(countdown(root)).toHaveTextContent("2:14");
  });

  it("reconnecting (item A): a neutral Reconnecting pill in the top line", () => {
    const root = setup({}, { reconnecting: true });
    const pill = within(root).getByText("Reconnecting").closest("[class*='bg-']")!;
    expect(pill.className).toContain(TONES.neutral.bg);
    expect(countdown(root)).toHaveTextContent("2:14");
  });

  it("no Reconnecting pill otherwise", () => {
    const root = setup();
    expect(within(root).queryByText("Reconnecting")).not.toBeInTheDocument();
  });

  it("names the venue zone and adds your time when the viewer's zone differs", () => {
    const root = setup({}, { viewerZone: "America/New_York" });
    expect(root).toHaveTextContent("20:03:16 Berlin time");
    expect(root).toHaveTextContent("14:03:16 your time");
  });

  it("gives the venue clock and your time clock the lead size", () => {
    const root = setup({}, { viewerZone: "America/New_York" });
    expect(within(root).getByText("20:03:16").className).toContain("text-lead");
    expect(within(root).getByText("14:03:16").className).toContain("text-lead");
  });

  it("ended: adds your time under the end clock when the zones differ", () => {
    const root = setup(
      { phase: "ended", title: null, clockSeconds: null, progress: null, nextTitle: null, pace: null, endedAtMs: Date.parse("2026-12-16T21:10:00Z") },
      { viewerZone: "America/New_York" },
    );
    expect(root).toHaveTextContent("16:10 your time");
  });

  it("labels the progress bar distinctly from the timer", () => {
    const root = setup();
    expect(within(root).getByRole("progressbar")).toHaveAccessibleName("Time used");
  });

  it("keeps the venue clock plain when the zones match", () => {
    const root = setup();
    expect(root).not.toHaveTextContent("your time");
    expect(root).not.toHaveTextContent("Berlin time");
  });
});
