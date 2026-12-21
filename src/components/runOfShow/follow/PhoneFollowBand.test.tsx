import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { PhoneFollowBand } from "./PhoneFollowBand";
import { upNext, yourNext } from "./upcoming";
import { LIVE, NOW, ROWS } from "./fixtures";

const me = { artistId: "me", name: "Dev Artist", stillBooked: true };
const VIEW: RunOfShowViewRow[] = ROWS.map((r) => ({
  ...r, startClock: null, offsetSeconds: 0, cells: {}, artists: r.id === "duet" || r.id === "finale" ? [me] : [],
}));

beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ["Date", "setInterval", "clearInterval"] }));
afterEach(() => vi.useRealTimers());

function setup(extra: Partial<React.ComponentProps<typeof PhoneFollowBand>> = {}) {
  return renderWithProviders(
    <PhoneFollowBand live={LIVE} rows={VIEW} liveRows={ROWS} myArtistId="me" offsetMs={0} venueZone="Europe/Berlin" context="Gala · Tempodrom" {...extra} />,
  );
}

describe("PhoneFollowBand", () => {
  it("shows the state, where it plays, the countdown, the current title and You", () => {
    setup();
    const band = screen.getByTestId("phone-follow-band");
    expect(band).toHaveTextContent("Live");
    expect(band).toHaveTextContent("Gala · Tempodrom");
    // 4:30 planned, 2:16 played.
    expect(band).toHaveTextContent("2:14");
    expect(band).toHaveTextContent("left · Now");
    expect(screen.getByText("Aerial duet")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("You")).toBeInTheDocument();
  });

  it("names what is up next and the viewer's own next row", () => {
    setup();
    const band = screen.getByTestId("phone-follow-band");
    expect(band).toHaveTextContent("Up next");
    expect(band).toHaveTextContent("Act one main block");
    expect(band).toHaveTextContent("Your next:");
    expect(band).toHaveTextContent("Finale");
  });

  it("leaves out You and Your next for a viewer with no rows", () => {
    setup({ myArtistId: null });
    expect(screen.queryByText("You")).toBeNull();
    expect(screen.getByTestId("phone-follow-band")).not.toHaveTextContent("Your next");
  });
});

describe("upNext and yourNext", () => {
  it("skip sections, untimed rows and the current row", () => {
    expect(upNext(LIVE, ROWS, NOW)?.title).toBe("Act one main block");
    expect(yourNext(VIEW, LIVE, ROWS, "me", NOW)?.title).toBe("Finale");
    expect(upNext({ ...LIVE, currentRowId: "finale" }, ROWS, NOW)).toBeNull();
  });
});
