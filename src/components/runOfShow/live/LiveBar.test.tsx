import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act as rtlAct, fireEvent, screen, within } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { LiveRpcResult } from "@/data/runOfShowLive";
import type { LiveRow, RunOfShowLiveState } from "@/lib/runOfShow/live";
import { LiveBar } from "./LiveBar";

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

const cells = new Map<string, Record<string, string>>([["duet", { dept_notes: "Rig check done, haze low" }]]);

function setup(extra: Partial<React.ComponentProps<typeof LiveBar>> = {}) {
  const act = vi.fn().mockResolvedValue({ ok: true } as unknown as LiveRpcResult);
  const onTakeOver = vi.fn();
  renderWithProviders(
    <LiveBar
      showTitle="Moonlight Revue"
      venueZone="Europe/Berlin"
      viewerZone="Europe/Berlin"
      live={baseLive}
      rows={rows}
      cellsByRow={cells}
      notesKey="dept_notes"
      plannedMinutes={120}
      offsetMs={0}
      isCaller
      act={act}
      pending={false}
      onTakeOver={onTakeOver}
      {...extra}
    />,
  );
  return { act, onTakeOver, bar: screen.getByRole("region", { name: "Live" }) };
}

/** Opens the caller's More menu (Radix opens on Enter in jsdom). */
function openMore() {
  fireEvent.keyDown(screen.getByRole("button", { name: "More live actions" }), { key: "Enter" });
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

describe("LiveBar", () => {
  it("shows the state and the three clocks on one line, and who calls in the More menu", () => {
    const { bar } = setup();
    expect(within(bar).getByText("Live")).toBeInTheDocument();
    expect(within(bar).queryByText(/called by/)).not.toBeInTheDocument();
    openMore();
    expect(screen.getByText("Moonlight Revue · Session 1 · called by Anna K.")).toBeInTheDocument();
    expect(byText("Projected end 21:46:20")).toBeInTheDocument();
    expect(byText("Planned end 21:45:00")).toBeInTheDocument();
    expect(byText("Now 20:03:16")).toBeInTheDocument();
  });

  it("shows Paused instead of Live while paused", () => {
    const { bar } = setup({ live: { ...baseLive, state: "paused", pausedAt: iso(0) } });
    expect(within(bar).getByText("Paused")).toBeInTheDocument();
    expect(within(bar).queryByText("Live")).not.toBeInTheDocument();
  });

  it("counts down the current item with its title, and leaves the notes to the row", () => {
    setup();
    expect(byText("2:14")).toBeInTheDocument();
    expect(byText("left of 4:30")).toBeInTheDocument();
    expect(screen.getByText("Aerial duet")).toBeInTheDocument();
    expect(screen.queryByText(/Rig check done/)).not.toBeInTheDocument();
    rtlAct(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(byText("2:13")).toBeInTheDocument();
  });

  it("announces the title politely but not the ticking countdown", () => {
    setup();
    expect(screen.getByText("Aerial duet").closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(byText("2:14").closest("[aria-live]")).toBeNull();
  });

  it("shows running behind in the waiting tone", () => {
    setup();
    expect(byText("1:20 behind plan").closest(`.${CSS.escape(TONES.waiting.fg)}`)).not.toBeNull();
  });

  it("shows running ahead in the confirmed tone", () => {
    setup({ plannedMinutes: 125 });
    expect(byText("3:40 ahead of plan").closest(`.${CSS.escape(TONES.confirmed.fg)}`)).not.toBeNull();
  });

  it("counts up past the item's time in the risk tone", () => {
    setup({ live: { ...baseLive, currentStartedAt: iso(282) } });
    const over = byText("+0:12");
    expect(over.closest(`.${CSS.escape(TONES.risk.fg)}`)).not.toBeNull();
    rtlAct(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(byText("+0:13")).toBeInTheDocument();
  });

  it("leaves Up next to the sheet: the next row sits right under the current one", () => {
    setup();
    expect(screen.queryByText(/Up next/)).not.toBeInTheDocument();
  });

  it("says no row is current when the current row is gone, and keeps the clock", () => {
    setup({ live: { ...baseLive, currentRowId: null } });
    expect(screen.getByText("No row is current")).toBeInTheDocument();
    expect(byText("Now 20:03:16")).toBeInTheDocument();
  });

  it("gives the caller Back, Pause, Next, and End show in the More menu", () => {
    const { act } = setup();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Pause" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "End show" })).not.toBeInTheDocument();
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

  it("turns Next into End show on the last callable row, behind the same confirm", async () => {
    const { act } = setup({ live: { ...baseLive, currentRowId: "finale" } });
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
    expect(byText("left of 55:50 · last row")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End show" }));
    expect(act).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    await rtlAct(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End show" }));
    });
    expect(act).toHaveBeenCalledWith({ kind: "end" });
  });

  it("keeps Next, and no last row hint, before the last row", () => {
    setup();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    expect(screen.queryByText(/last row/)).toBeNull();
  });

  it("paces a run with no slot of its own by the row lengths, and says so", () => {
    // A rehearsal: the server stamps the planned start with the start itself.
    const start = iso(1100);
    setup({ live: { ...baseLive, showStartedAt: start, plannedStartAt: start } });
    expect(screen.getByText(/Rehearsal, paced by planned lengths/)).toBeInTheDocument();
    // Rows plan 6920 s from the start 1100 s ago; 134 s + 6050 s are still to run: 6:04 behind.
    expect(byText("6:04 behind plan")).toBeInTheDocument();
  });

  it("names no rehearsal pace on a scheduled run", () => {
    setup();
    expect(screen.queryByText(/Rehearsal, paced/)).toBeNull();
  });

  it("disables Back on the first callable row", () => {
    setup({ live: { ...baseLive, currentRowId: "doors" } });
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("marks the controls aria-disabled and inert while a call is pending", () => {
    const { act } = setup({ pending: true });
    const next = screen.getByRole("button", { name: "Next" });
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(next).toBeEnabled();
    fireEvent.click(next);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(act).not.toHaveBeenCalled();
  });

  it("keeps focus on Next across a pending step and keeps the keys working afterwards", () => {
    const act = vi.fn().mockResolvedValue({ ok: true } as unknown as LiveRpcResult);
    const props = {
      showTitle: "Moonlight Revue",
      live: baseLive,
      rows,
      cellsByRow: cells,
      notesKey: "dept_notes",
      plannedMinutes: 120,
      offsetMs: 0,
      isCaller: true,
      act,
      onTakeOver: vi.fn(),
      venueZone: "Europe/Berlin",
      viewerZone: "Europe/Berlin",
    };
    const { rerender } = renderWithProviders(<LiveBar {...props} pending={false} />);
    const next = screen.getByRole("button", { name: "Next" });
    next.focus();
    fireEvent.click(next);
    expect(act).toHaveBeenCalledTimes(1);
    rerender(<LiveBar {...props} pending />);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(next);
    fireEvent.keyDown(next, { key: "ArrowRight" });
    expect(act).toHaveBeenCalledTimes(1);
    rerender(<LiveBar {...props} pending={false} />);
    expect(next).toHaveFocus();
    fireEvent.keyDown(next, { key: "ArrowRight" });
    expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "next" });
    expect(act).toHaveBeenCalledTimes(2);
  });

  describe("docked current row", () => {
    it("docks nothing while the current row is in view", () => {
      setup();
      expect(screen.queryByTestId("live-docked-row")).not.toBeInTheDocument();
    });

    it("docks the current row with its clock, time left, title and labelled note", () => {
      const onBack = vi.fn();
      setup({ notesLabel: "Notes", docked: { clock: "20:01", onBack } });
      const dock = screen.getByTestId("live-docked-row");
      expect(within(dock).getByText("20:01")).toBeInTheDocument();
      expect(within(dock).getByText("Aerial duet")).toBeInTheDocument();
      expect(within(dock).getByText("Notes: Rig check done, haze low")).toBeInTheDocument();
      fireEvent.click(within(dock).getByRole("button", { name: "Back to row" }));
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it("docks no note when the notes cell is empty", () => {
      setup({ cellsByRow: new Map(), docked: { clock: null, onBack: vi.fn() } });
      const dock = screen.getByTestId("live-docked-row");
      expect(within(dock).queryByText(/Rig check/)).not.toBeInTheDocument();
    });
  });

  describe("keys", () => {
    it("steps with Space and the arrows and pauses with P while focus is in the bar", () => {
      const { act, bar } = setup();
      bar.focus();
      fireEvent.keyDown(bar, { key: " " });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "next" });
      fireEvent.keyDown(bar, { key: "ArrowRight" });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "next" });
      fireEvent.keyDown(bar, { key: "ArrowLeft" });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "back" });
      fireEvent.keyDown(bar, { key: "p" });
      expect(act).toHaveBeenLastCalledWith({ kind: "pause" });
      expect(act).toHaveBeenCalledTimes(4);
    });

    it("resumes with P while paused", () => {
      const { act, bar } = setup({ live: { ...baseLive, state: "paused", pausedAt: iso(0) } });
      fireEvent.keyDown(bar, { key: "P" });
      expect(act).toHaveBeenCalledWith({ kind: "resume" });
    });

    it("steps with a key pressed anywhere on the page, not only in the bar", () => {
      const { act } = setup();
      fireEvent.keyDown(document.body, { key: " " });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "next" });
      fireEvent.keyDown(document.body, { key: "ArrowLeft" });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "back" });
      fireEvent.keyDown(document.body, { key: "p" });
      expect(act).toHaveBeenLastCalledWith({ kind: "pause" });
      expect(act).toHaveBeenCalledTimes(3);
    });

    it("keeps the live keys working with focus on a cell in the grid", () => {
      const { act } = setup();
      const grid = document.createElement("div");
      grid.setAttribute("role", "grid");
      const cell = document.createElement("button");
      grid.appendChild(cell);
      document.body.appendChild(grid);
      fireEvent.keyDown(cell, { key: " " });
      expect(act).not.toHaveBeenCalled();
      fireEvent.keyDown(cell, { key: "ArrowRight" });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "next" });
      fireEvent.keyDown(cell, { key: "ArrowLeft" });
      expect(act).toHaveBeenLastCalledWith({ kind: "step", dir: "back" });
      fireEvent.keyDown(cell, { key: "p" });
      expect(act).toHaveBeenLastCalledWith({ kind: "pause" });
      grid.remove();
    });

    it("ignores a held key so it never runs through cues", () => {
      const { act } = setup();
      fireEvent.keyDown(document.body, { key: "ArrowRight" });
      fireEvent.keyDown(document.body, { key: "ArrowRight", repeat: true });
      fireEvent.keyDown(document.body, { key: " ", repeat: true });
      fireEvent.keyDown(document.body, { key: "p", repeat: true });
      expect(act).toHaveBeenCalledTimes(1);
    });

    it("leaves a key another handler already took", () => {
      const { act } = setup();
      const other = document.createElement("div");
      other.addEventListener("keydown", (e) => e.preventDefault());
      document.body.appendChild(other);
      fireEvent.keyDown(other, { key: "ArrowRight" });
      expect(act).not.toHaveBeenCalled();
      other.remove();
    });

    it.each(["menu", "listbox", "dialog", "alertdialog", "tablist", "radiogroup", "slider", "tree", "combobox", "toolbar", "menubar", "spinbutton", "treegrid"])(
      "leaves keys inside a %s to it",
      (role) => {
        const { act } = setup();
        const host = document.createElement("div");
        host.setAttribute("role", role);
        const cell = document.createElement("button");
        host.appendChild(cell);
        document.body.appendChild(host);
        fireEvent.keyDown(cell, { key: " " });
        fireEvent.keyDown(cell, { key: "ArrowRight" });
        fireEvent.keyDown(cell, { key: "ArrowLeft" });
        fireEvent.keyDown(cell, { key: "p" });
        expect(act).not.toHaveBeenCalled();
        host.remove();
      },
    );

    it("leaves keys typed into editable text to it", () => {
      const { act } = setup();
      const editor = document.createElement("div");
      editor.setAttribute("contenteditable", "true");
      const inner = document.createElement("span");
      editor.appendChild(inner);
      document.body.appendChild(editor);
      fireEvent.keyDown(inner, { key: " " });
      fireEvent.keyDown(inner, { key: "p" });
      fireEvent.keyDown(inner, { key: "ArrowRight" });
      expect(act).not.toHaveBeenCalled();
      editor.remove();
    });

    it("leaves keys alone while a dialog is open, even with focus on the body", () => {
      const { act } = setup();
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("data-state", "open");
      document.body.appendChild(dialog);
      fireEvent.keyDown(document.body, { key: " " });
      fireEvent.keyDown(document.body, { key: "ArrowRight" });
      expect(act).not.toHaveBeenCalled();
      dialog.remove();
    });

    it("leaves Space on a button outside the bar to that button", () => {
      const { act } = setup();
      const other = document.createElement("button");
      document.body.appendChild(other);
      fireEvent.keyDown(other, { key: " " });
      expect(act).not.toHaveBeenCalled();
      fireEvent.keyDown(other, { key: "ArrowRight" });
      expect(act).toHaveBeenCalledWith({ kind: "step", dir: "next" });
      other.remove();
    });

    it("stops listening once unmounted", () => {
      const act = vi.fn().mockResolvedValue({ ok: true } as unknown as LiveRpcResult);
      const { unmount } = renderWithProviders(
        <LiveBar
          showTitle="Moonlight Revue"
          venueZone="Europe/Berlin"
          viewerZone="Europe/Berlin"
          live={baseLive}
          rows={rows}
          cellsByRow={cells}
          notesKey="dept_notes"
          plannedMinutes={120}
          offsetMs={0}
          isCaller
          act={act}
          pending={false}
          onTakeOver={vi.fn()}
        />,
      );
      unmount();
      fireEvent.keyDown(document.body, { key: "ArrowRight" });
      expect(act).not.toHaveBeenCalled();
    });

    it("leaves a key inside an input in the bar to the input", () => {
      const { act, bar } = setup();
      const input = document.createElement("input");
      bar.appendChild(input);
      fireEvent.keyDown(input, { key: " " });
      fireEvent.keyDown(input, { key: "ArrowRight" });
      fireEvent.keyDown(input, { key: "p" });
      expect(act).not.toHaveBeenCalled();
    });

    it("leaves Space on a focused button to that button", () => {
      const { act } = setup();
      const pause = screen.getByRole("button", { name: "Pause" });
      pause.focus();
      fireEvent.keyDown(pause, { key: " " });
      fireEvent.click(pause);
      expect(act).toHaveBeenCalledTimes(1);
      expect(act).toHaveBeenCalledWith({ kind: "pause" });
    });

    it("does not step past the last callable row", () => {
      const { act, bar } = setup({ live: { ...baseLive, currentRowId: "finale" } });
      fireEvent.keyDown(bar, { key: "ArrowRight" });
      expect(act).not.toHaveBeenCalled();
    });

    it("does nothing for a non-caller", () => {
      const { act, bar } = setup({ isCaller: false });
      fireEvent.keyDown(bar, { key: "ArrowRight" });
      fireEvent.keyDown(bar, { key: "p" });
      expect(act).not.toHaveBeenCalled();
    });
  });

  it("shows a non-caller no controls and offers to take over", () => {
    const { onTakeOver } = setup({ isCaller: false });
    for (const name of ["Next", "Back", "Pause", "End show"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "More live actions" })).not.toBeInTheDocument();
    expect(screen.getByText("called by Anna K.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take over calling" }));
    expect(onTakeOver).toHaveBeenCalled();
  });

  it("does not offer Open timer without a handler", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Open timer" })).not.toBeInTheDocument();
    expect(screen.queryByText("Open timer")).not.toBeInTheDocument();
  });

  it("offers Open timer between Pause and More, styled like the band's other buttons", () => {
    const onOpenTimer = vi.fn();
    const { act, bar } = setup({ onOpenTimer });
    const names = within(bar)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim());
    expect(names.indexOf("Open timer")).toBe(names.indexOf("Pause") + 1);
    expect(names.indexOf("More live actions")).toBe(names.indexOf("Open timer") + 1);
    expect(names.indexOf("Next")).toBe(names.indexOf("More live actions") + 1);
    const button = within(bar).getByRole("button", { name: "Open timer" });
    expect(button.className).toContain("border-accent-700");
    expect(button.className).toContain("bg-transparent");
    fireEvent.click(button);
    expect(onOpenTimer).toHaveBeenCalledTimes(1);
    expect(act).not.toHaveBeenCalled();
  });

  it("offers Open timer to a non-caller too", () => {
    const onOpenTimer = vi.fn();
    setup({ isCaller: false, onOpenTimer });
    fireEvent.click(screen.getByRole("button", { name: "Open timer" }));
    expect(onOpenTimer).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Take over calling" })).toBeInTheDocument();
  });

  it("shows the key hints and the editing line in the More menu", () => {
    setup();
    expect(screen.queryByText("Editing stays on. Changes reach the crew right away.")).not.toBeInTheDocument();
    openMore();
    expect(byText("Space or → next")).toBeInTheDocument();
    expect(byText("← back")).toBeInTheDocument();
    expect(byText("P pause")).toBeInTheDocument();
    expect(screen.getByText("Editing stays on. Changes reach the crew right away.")).toBeInTheDocument();
  });

  it("asks before ending, and only the dialog's End show ends", async () => {
    const { act } = setup();
    openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: "End show" }));
    expect(act).not.toHaveBeenCalled();
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("End the show?")).toBeInTheDocument();
    await rtlAct(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "End show" }));
    });
    expect(act).toHaveBeenCalledTimes(1);
    expect(act).toHaveBeenCalledWith({ kind: "end" });
  });

  it("calls nothing when the end dialog is cancelled", () => {
    const { act } = setup();
    openMore();
    fireEvent.click(screen.getByRole("menuitem", { name: "End show" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(act).not.toHaveBeenCalled();
  });

  describe("time zones", () => {
    it("reads every clock in the venue zone and adds the viewer's time when it differs", () => {
      setup({ venueZone: "Europe/London", viewerZone: "Europe/Berlin" });
      // Planned start 18:45Z + 120 min = 20:45 London.
      expect(screen.getByText("20:45:00")).toBeInTheDocument();
      expect(screen.getByText(/London time/)).toBeInTheDocument();
      expect(screen.getByText(/your time/)).toBeInTheDocument();
    });

    it("shows no zone words when venue and viewer agree", () => {
      setup();
      expect(screen.queryByText(/your time/)).toBeNull();
      expect(screen.queryByText(/Berlin time/)).toBeNull();
    });
  });
});
