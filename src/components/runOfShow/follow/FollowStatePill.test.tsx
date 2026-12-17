import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { TONES } from "@/components/ui/tones";
import { FollowStatePill } from "./FollowStatePill";
import { LIVE, NOW } from "./fixtures";

function byText(text: string): HTMLElement {
  return screen.getByText((_, el) => {
    if (!el || el.textContent?.trim() !== text) return false;
    return Array.from(el.children).every((c) => c.textContent?.trim() !== text);
  });
}

describe("FollowStatePill", () => {
  it("names the row it is paused at, in the waiting tone", () => {
    renderWithProviders(
      <FollowStatePill live={{ ...LIVE, state: "paused", pausedAt: new Date(NOW).toISOString() }} currentTitle="Aerial duet" venueZone="Europe/Berlin" />,
    );
    const pill = byText("Paused at Aerial duet");
    expect(pill.closest("[class*='bg-']")!.className).toContain(TONES.waiting.bg);
  });

  it("shows the ended clock in the venue zone and the show length, neutral", () => {
    // 21:47:30 Berlin; started 2:17:12 earlier.
    const endedAt = Date.parse("2026-12-16T20:47:30Z");
    renderWithProviders(
      <FollowStatePill
        live={{
          ...LIVE,
          state: "ended",
          currentRowId: null,
          endedAt: new Date(endedAt).toISOString(),
          showStartedAt: new Date(endedAt - 8232_000).toISOString(),
        }}
        currentTitle={null}
        venueZone="Europe/Berlin"
      />,
    );
    const pill = byText("Ended 21:47 · 2:17:12");
    expect(pill.closest("[class*='bg-']")!.className).toContain(TONES.neutral.bg);
    expect(byText("21:47").className).toContain("tabular-nums");
    expect(byText("2:17:12").className).toContain("tabular-nums");
  });

  it("says Ended with no times when the times are withheld", () => {
    renderWithProviders(
      <FollowStatePill live={{ ...LIVE, state: "ended", currentRowId: null, endedAt: null, showStartedAt: null }} currentTitle={null} venueZone="Europe/Berlin" />,
    );
    expect(byText("Ended")).toBeInTheDocument();
  });

  it("renders nothing while idle or live", () => {
    const { container, rerender } = renderWithProviders(
      <FollowStatePill live={{ ...LIVE, state: "idle", currentRowId: null }} currentTitle={null} venueZone="Europe/Berlin" />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<FollowStatePill live={LIVE} currentTitle="Aerial duet" venueZone="Europe/Berlin" />);
    expect(container).toBeEmptyDOMElement();
  });
});
