import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";

import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
import { CallerBanner } from "./CallerBanner";

const live: RunOfShowLiveState = {
  sheetId: "sheet-1",
  state: "live",
  currentRowId: "duet",
  currentStartedAt: null,
  pausedAt: null,
  pausedSeconds: 0,
  showStartedAt: null,
  plannedStartAt: null,
  endedAt: null,
  callerUserId: "u-anna",
  stepSeq: 4,
  keepTimes: true,
  runId: "run-1",
  session: 1,
  updatedAt: null,
  lastActivityAt: null,
  callerName: "Anna K.",
};

function setup(props: Partial<React.ComponentProps<typeof CallerBanner>> = {}) {
  const onTakeOver = vi.fn();
  const view = renderWithProviders(
    <CallerBanner
      live={live}
      meUserId="u-ben"
      currentTitle="Aerial duet"
      absentSeconds={40}
      wasCaller={false}
      onTakeOver={onTakeOver}
      {...props}
    />,
  );
  return { onTakeOver, ...view };
}

describe("CallerBanner", () => {
  it("warns a non-caller after 30 seconds and offers to take over", () => {
    const { onTakeOver } = setup();
    const alert = screen.getByRole("status");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(alert.textContent).toMatch(/^Anna K\.'s screen stopped answering 40 s ago\.Anna K\.'s screen stopped answering\. The .+ is still on Aerial duet\./);
    expect(alert.className).toContain(TONES.waiting.bg);
    fireEvent.click(screen.getByRole("button", { name: "Take over calling" }));
    expect(onTakeOver).toHaveBeenCalledTimes(1);
  });

  it("hides the ticking seconds from screen readers and gives them a static sentence", () => {
    setup();
    const ticking = screen.getByText("40").closest("[aria-hidden='true']") as HTMLElement;
    expect(ticking.textContent).toBe("Anna K.'s screen stopped answering 40 s ago.");
    expect(screen.getByText("Anna K.'s screen stopped answering.")).toHaveClass("sr-only");
  });

  it("shows the seconds as a Metric", () => {
    setup();
    expect(screen.getByText("40").className).toContain("tabular-nums");
  });

  it("drops the second sentence when no row is current", () => {
    setup({ currentTitle: null });
    expect(screen.getByRole("status").textContent).toBe("Anna K.'s screen stopped answering 40 s ago.Anna K.'s screen stopped answering.Take over calling");
  });

  it("falls back to Someone when the caller has no name", () => {
    setup({ live: { ...live, callerName: null } });
    expect(screen.getByRole("status").textContent).toMatch(/^Someone's screen/);
  });

  it("renders nothing under 30 seconds or without a measurement", () => {
    const a = setup({ absentSeconds: 29 });
    expect(a.container.firstChild).toBeNull();
    a.unmount();
    const b = setup({ absentSeconds: null });
    expect(b.container.firstChild).toBeNull();
  });

  it("tells the previous caller who calls now, without a button", () => {
    setup({ wasCaller: true, absentSeconds: null });
    const note = screen.getByRole("status");
    expect(note.textContent).toMatch(/^Anna K\. is calling the .+ now\. Ask them to hand back, or follow along\.$/);
    expect(note.className).toContain(TONES.accent.bg);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the amber banner when the previous caller's successor is absent", () => {
    setup({ wasCaller: true, absentSeconds: 45 });
    expect(screen.getByRole("status").textContent).toContain("stopped answering 45 s ago");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("renders nothing for the current caller", () => {
    const { container } = setup({ meUserId: "u-anna", wasCaller: true, absentSeconds: 90 });
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing unless the show is live or paused", () => {
    for (const state of ["idle", "ended"] as const) {
      const { container, unmount } = setup({ live: { ...live, state } });
      expect(container.firstChild).toBeNull();
      unmount();
    }
    const { container } = setup({ live: { ...live, state: "paused" } });
    expect(container.firstChild).not.toBeNull();
  });
});
