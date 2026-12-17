import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, fireEvent } from "@testing-library/react";

import { toast } from "sonner";
import { renderWithProviders } from "@/test/renderWithProviders";
import { GoLiveButton } from "./GoLiveButton";
import type { LiveRpcResult } from "@/data/runOfShowLive";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));

const today = new Date("2026-12-16T18:00:00Z");
const result = (ok: boolean, reason: LiveRpcResult["reason"] = null) =>
  ({ ok, reason, state: {}, serverNow: today.toISOString() }) as unknown as LiveRpcResult;

function setup(
  extra: Partial<React.ComponentProps<typeof GoLiveButton>> = {},
  actResult: LiveRpcResult | null = result(true),
) {
  const act = vi.fn().mockResolvedValue(actResult);
  renderWithProviders(
    <GoLiveButton dateIso="2026-12-16" venueZone="Europe/Berlin" session={2} hasCallableRows pending={false} now={() => today} act={act} {...extra} />,
  );
  return act;
}

describe("GoLiveButton", () => {
  it("goes live straight away on the show day", async () => {
    const act = setup();
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    expect(act).toHaveBeenCalledWith({ kind: "start", session: 2, keepTimes: true });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  describe("Berlin day boundary", () => {
    // 23:30Z on 16 December is already 00:30 on the 17th in Berlin.
    const lateUtc = new Date("2026-12-16T23:30:00Z");

    it("treats the Berlin date as today, so a show dated the 17th starts directly", () => {
      const act = setup({ dateIso: "2026-12-17", now: () => lateUtc });
      fireEvent.click(screen.getByRole("button", { name: "Go live" }));
      expect(act).toHaveBeenCalledWith({ kind: "start", session: 2, keepTimes: true });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("asks about a rehearsal for a show dated the 16th, which is yesterday in Berlin", () => {
      const act = setup({ dateIso: "2026-12-16", now: () => lateUtc });
      fireEvent.click(screen.getByRole("button", { name: "Go live" }));
      expect(act).not.toHaveBeenCalled();
      expect(screen.getByText("Go live for a rehearsal?")).toBeInTheDocument();
    });
  });

  it("asks first on another day, with the box checked", async () => {
    const act = setup({ dateIso: "2026-12-20" });
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    expect(act).not.toHaveBeenCalled();
    expect(screen.getByText("Go live for a rehearsal?")).toBeInTheDocument();
    expect(screen.getByRole("alertdialog").textContent).toMatch(/This show is on .*20\/12\/2026/);
    expect(screen.getByRole("checkbox", { name: "Don't keep the times from this run" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("starts a rehearsal that does not keep its times", async () => {
    const act = setup({ dateIso: "2026-12-20" });
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Go live now" }));
    expect(act).toHaveBeenCalledWith({ kind: "start", session: 2, keepTimes: false });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("keeps the times when the box is unchecked", async () => {
    const act = setup({ dateIso: "2026-12-20" });
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Don't keep the times from this run" }));
    fireEvent.click(screen.getByRole("button", { name: "Go live now" }));
    expect(act).toHaveBeenCalledWith({ kind: "start", session: 2, keepTimes: true });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("calls nothing on Cancel", async () => {
    const act = setup({ dateIso: "2026-12-20" });
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(act).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("is disabled without callable rows", () => {
    setup({ hasCallableRows: false });
    expect(screen.getByRole("button", { name: "Go live" })).toBeDisabled();
  });

  it("closes without a toast on already_live", async () => {
    const act = setup({ dateIso: "2026-12-20" }, result(false, "already_live"));
    fireEvent.click(screen.getByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Go live now" }));
    expect(act).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.message).not.toHaveBeenCalled();
  });

  it("reads the show day in the venue zone", async () => {
    // 00:30 on the 17th in Berlin is still the 16th in London: a London date goes live directly.
    const late = new Date("2026-12-16T23:30:00Z");
    const act = setup({ venueZone: "Europe/London", now: () => late });
    fireEvent.click(screen.getByRole("button", { name: /go live/i }));
    await waitFor(() => expect(act).toHaveBeenCalledWith({ kind: "start", session: 2, keepTimes: true }));
  });
});
