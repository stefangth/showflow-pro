import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act as rtlAct, fireEvent, screen, within } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import type { LiveRpcResult } from "@/data/runOfShowLive";
import type { LiveRow, RunOfShowLiveState } from "@/lib/runOfShow/live";
import { CallerPhone } from "./CallerPhone";

// 20:03:16 in Berlin (CET, UTC+1) on the show day.
const NOW = Date.parse("2026-12-16T19:03:16Z");
const iso = (secondsBeforeNow: number) => new Date(NOW - secondsBeforeNow * 1000).toISOString();

const rows: LiveRow[] = [
  { id: "doors", kind: "item", timed: true, durationSeconds: 600, title: "Doors" },
  { id: "duet", kind: "item", timed: true, durationSeconds: 270, title: "Aerial duet" },
  { id: "act1", kind: "section", timed: true, durationSeconds: null, title: "Act one" },
  { id: "main", kind: "item", timed: true, durationSeconds: 2700, title: "Act one main block" },
  { id: "loose", kind: "item", timed: false, durationSeconds: 300, title: "Loose end" },
  { id: "finale", kind: "item", timed: true, durationSeconds: 3350, title: "Finale" },
];

const baseLive: RunOfShowLiveState = {
  sheetId: "sheet-1",
  state: "live",
  currentRowId: "duet",
  // Started 20:01:00 Berlin, 136 s before now: 2:14 of 4:30 left.
  currentStartedAt: iso(136),
  pausedAt: null,
  pausedSeconds: 0,
  showStartedAt: iso(1100),
  // 19:45:00 Berlin; with 120 planned minutes the planned end is 21:45:00.
  plannedStartAt: "2026-12-16T18:45:00Z",
  endedAt: null,
  callerUserId: "u-anna",
  stepSeq: 4,
  keepTimes: true,
  runId: "run-1",
  session: 1,
  updatedAt: iso(136),
  lastActivityAt: iso(136),
  callerName: "Anna K.",
};

const cells = new Map<string, Record<string, string>>([
  ["duet", { dept_notes: "Rig check done, haze low" }],
  ["main", { dept_notes: "Quick change SR" }],
]);

const artists = new Map<string, string[]>([["duet", ["Sara Lind", "Tom Berg"]]]);

function setup(extra: Partial<React.ComponentProps<typeof CallerPhone>> = {}) {
  const act = vi.fn().mockResolvedValue({ ok: true } as unknown as LiveRpcResult);
  const onViewSheet = vi.fn();
  renderWithProviders(
    <CallerPhone
      showTitle="Moonlight Revue"
      venueZone="Europe/Berlin"
      viewerZone="Europe/Berlin"
      live={baseLive}
      rows={rows}
      cellsByRow={cells}
      artistsByRow={artists}
      notesKey="dept_notes"
      plannedMinutes={120}
      offsetMs={0}
      act={act}
      pending={false}
      onViewSheet={onViewSheet}
      {...extra}
    />,
  );
  return { act, onViewSheet, root: screen.getByRole("region", { name: "Live" }) };
}

/** The innermost element whose whole text is `text` (text split across Metric spans included). */
function byText(text: string): HTMLElement {
  return screen.getByText((_, el) => {
    if (!el || el.textContent?.trim() !== text) return false;
    return Array.from(el.children).every((c) => c.textContent?.trim() !== text);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("CallerPhone", () => {
  it("shows Live, the show title and the clock", () => {
    const { root } = setup();
    expect(within(root).getByText("Live")).toBeInTheDocument();
    expect(within(root).getByText("Moonlight Revue")).toBeInTheDocument();
    expect(byText("20:03:16")).toBeInTheDocument();
  });

  it("shows how the show is running and the projected end", () => {
    setup();
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(byText("1:20 behind plan")).toBeInTheDocument();
    expect(screen.getByText("Projected end")).toBeInTheDocument();
    expect(byText("21:46:20")).toBeInTheDocument();
  });

  it("shows the current row with its artists, notes, countdown and progress", () => {
    setup();
    expect(screen.getAllByText("Now").length).toBeGreaterThan(0);
    expect(screen.getByText("Aerial duet")).toBeInTheDocument();
    expect(screen.getByText("Sara Lind, Tom Berg")).toBeInTheDocument();
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Rig check done, haze low")).toBeInTheDocument();
    expect(byText("2:14")).toBeInTheDocument();
    expect(byText("Left of 4:30 · started 20:01:00")).toBeInTheDocument();
    // 136 of 270 seconds played.
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", String(Math.round((136 / 270) * 100)));
    rtlAct(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(byText("2:13")).toBeInTheDocument();
  });

  it("labels the notes card with the notes column's label when given", () => {
    setup({ notesLabel: "Stage" });
    expect(screen.getByText("Stage")).toBeInTheDocument();
    expect(screen.queryByText("Notes")).not.toBeInTheDocument();
  });

  it("shows no notes card when the notes key is null", () => {
    setup({ notesKey: null });
    expect(screen.queryByText("Notes")).not.toBeInTheDocument();
    expect(screen.queryByText("Rig check done, haze low")).not.toBeInTheDocument();
    expect(screen.queryByText("Quick change SR")).not.toBeInTheDocument();
  });

  it("shows no artists line without artists for the row", () => {
    setup({ artistsByRow: undefined });
    expect(screen.queryByText("Sara Lind, Tom Berg")).not.toBeInTheDocument();
  });

  it("shows the up next card with title, notes and length", () => {
    setup();
    const card = screen.getByText("Up next").parentElement!.parentElement!;
    expect(within(card).getByText("Act one main block")).toBeInTheDocument();
    expect(within(card).getByText("Quick change SR")).toBeInTheDocument();
    expect(within(card).getByText("45:00")).toBeInTheDocument();
  });

  it("clamps the progress at 100 once the row runs over", () => {
    setup({ live: { ...baseLive, currentStartedAt: iso(400) } });
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("gives Back, Pause and a large Next, and Next calls act", () => {
    const { act } = setup();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Pause" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(act).toHaveBeenCalledWith({ kind: "step", dir: "next" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(act).toHaveBeenCalledWith({ kind: "step", dir: "back" });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(act).toHaveBeenCalledWith({ kind: "pause" });
  });

  it("offers Resume while paused", () => {
    const { act } = setup({ live: { ...baseLive, state: "paused", pausedAt: iso(0) } });
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(act).toHaveBeenCalledWith({ kind: "resume" });
  });

  it("keeps the controls focusable but inert while a call is pending", () => {
    const { act } = setup({ pending: true });
    const next = screen.getByRole("button", { name: "Next" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(act).not.toHaveBeenCalled();
  });

  it("disables Next on the last callable row", () => {
    setup({ live: { ...baseLive, currentRowId: "finale" } });
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("calls onViewSheet from View sheet", () => {
    const { onViewSheet } = setup();
    fireEvent.click(screen.getByRole("button", { name: "View sheet" }));
    expect(onViewSheet).toHaveBeenCalledTimes(1);
  });

  it("asks before ending, and only the dialog's End show ends", async () => {
    const { act } = setup();
    fireEvent.click(screen.getByRole("button", { name: "End show" }));
    expect(act).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("End the show?")).toBeInTheDocument();
    await rtlAct(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End show" }));
    });
    expect(act).toHaveBeenCalledTimes(1);
    expect(act).toHaveBeenCalledWith({ kind: "end" });
  });
});
