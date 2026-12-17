import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import { FOLLOW_LIVENESS_MS, FollowFooter } from "./FollowFooter";
import { NOW } from "./fixtures";

// 20:03:14 in Berlin.
const UPDATED = new Date(NOW - 2000);

describe("FollowFooter", () => {
  it("binds a Follow switch", () => {
    const onFollowChange = vi.fn();
    renderWithProviders(
      <FollowFooter follow onFollowChange={onFollowChange} updatedAt={UPDATED} reconnecting={false} viewerZone="Europe/Berlin" />,
    );
    const sw = screen.getByRole("switch", { name: "Follow" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    expect(onFollowChange).toHaveBeenCalledWith(false);
  });

  it("shows when it was last updated in the viewer's zone", () => {
    renderWithProviders(
      <FollowFooter follow={false} onFollowChange={() => {}} updatedAt={UPDATED} reconnecting={false} viewerZone="America/New_York" />,
    );
    expect(screen.getByRole("switch", { name: "Follow" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "Updated 14:03:14")).toBeInTheDocument();
    expect(screen.getByText("14:03:14").className).toContain("tabular-nums");
  });

  it("shows a neutral Reconnecting pill in place of Updated (approval item A)", () => {
    renderWithProviders(
      <FollowFooter follow onFollowChange={() => {}} updatedAt={UPDATED} reconnecting viewerZone="Europe/Berlin" />,
    );
    const pill = screen.getByText("Reconnecting");
    expect(pill.closest("[class*='bg-']")!.className).toContain(TONES.neutral.bg);
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument();
  });

  it("shows no Updated line before the first answer", () => {
    renderWithProviders(
      <FollowFooter follow onFollowChange={() => {}} updatedAt={null} reconnecting={false} viewerZone="Europe/Berlin" />,
    );
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument();
  });

  it("ticks the shown time every 5 s only while tracking", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(NOW);
    const { rerender } = renderWithProviders(
      <FollowFooter follow onFollowChange={() => {}} updatedAt={UPDATED} reconnecting={false} viewerZone="Europe/Berlin" />,
    );
    expect(vi.getTimerCount()).toBe(0);
    rerender(
      <FollowFooter follow onFollowChange={() => {}} updatedAt={UPDATED} reconnecting={false} tracking viewerZone="Europe/Berlin" />,
    );
    expect(vi.getTimerCount()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(FOLLOW_LIVENESS_MS);
    });
    expect(screen.getByText(/20:03:21/)).toBeInTheDocument();
    rerender(
      <FollowFooter follow onFollowChange={() => {}} updatedAt={UPDATED} reconnecting={false} viewerZone="Europe/Berlin" />,
    );
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
