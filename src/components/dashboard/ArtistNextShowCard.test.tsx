import { describe, it, expect, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
Object.assign(
  client,
  createFakeSupabase({
    "rpc:run_of_show_artist_names": {
      data: [
        { artist_id: "me", name: "Lena" },
        { artist_id: "a2", name: "Jonas Weber" },
      ],
      error: null,
    },
  } as never),
);

const holder: { data: unknown[] | undefined; artistId: string | null } = { data: undefined, artistId: "me" };
vi.mock("@/hooks/useMyRunOfShowDates", () => ({
  useMyRunOfShowDates: () => ({ data: holder.data, artistId: holder.artistId }),
}));
const realtime = vi.fn();
vi.mock("@/hooks/useRunOfShowRealtime", () => ({ useRunOfShowRealtime: (...a: unknown[]) => realtime(...a) }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => true }));
vi.mock("@/hooks/useBookingFlow", () => ({ useBookingFlow: () => ({ data: undefined }) }));

import { ArtistNextShowCard as Card } from "./ArtistNextShowCard";

const ArtistNextShowCard = () => (
  <MemoryRouter>
    <Card />
  </MemoryRouter>
);

const row = (id: string, kind: string, title: string, duration: number | null, artistIds: string[] = []) => ({
  id, kind, title, duration_seconds: duration, artistIds, cells: {}, position: 0,
});

const date = (overrides: Record<string, unknown> = {}) => ({
  showDateId: "d1", date: "2999-12-19", session_1: "19:30:00", session_2: null, session_3: null,
  duration_minutes: 30, venue: "Kesselhaus", show: { program: "Lantern Revue", sub_program: null },
  bookingStatus: "confirmed", sheet: { id: "sheet-1", updated_at: new Date().toISOString() },
  rows: [
    row("sec", "section", "Act one", null),
    row("r1", "item", "Welcome", 720),
    row("r2", "item", "Opening number", 360, ["me", "a2"]),
    row("n1", "note", "Doors", null, ["me"]),
    row("r3", "item", "Duet", 240, ["me"]),
  ],
  ...overrides,
});

describe("ArtistNextShowCard", () => {
  it("renders nothing without an upcoming date that has a run of show", () => {
    holder.data = [];
    const { container } = renderWithProviders(<ArtistNextShowCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it("leads with when the artist is on and links to the run of show", async () => {
    holder.data = [date()];
    renderWithProviders(<ArtistNextShowCard />);
    const card = screen.getByRole("region", { name: "Lantern Revue" });
    expect(within(card).getByText("You're on at")).toBeInTheDocument();
    expect(within(card).getAllByText("19:42").length).toBeGreaterThan(0);
    expect(within(card).getAllByText("Opening number").length).toBeGreaterThan(0);
    expect(await within(card).findAllByText(/with Jonas Weber/)).not.toHaveLength(0);
    expect(within(card).getByText("Booked")).toBeInTheDocument();
    // The later moment, and the whole running order marks the artist's rows.
    expect(within(card).getByText("Later")).toBeInTheDocument();
    expect(within(card).getAllByText("19:48").length).toBe(2);
    expect(within(card).getAllByText("You")).toHaveLength(2);
    expect(within(card).queryByText("Doors")).not.toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /Open run of show/ }).getAttribute("href")).toBe("/run-of-show/d1");
    expect(realtime).toHaveBeenCalledWith("sheet-1", true, undefined, [["bookings", "run-of-show-mine"]]);
  });

  it("counts from the start when the date has no session time", () => {
    holder.data = [date({ session_1: null })];
    renderWithProviders(<ArtistNextShowCard />);
    expect(screen.queryByText("You're on at")).not.toBeInTheDocument();
    expect(screen.getByText(/min after the start/).textContent).toBe("12 min after the start");
  });

  it("explains when the artist is on no row yet", () => {
    holder.data = [date({ rows: [row("r1", "item", "Welcome", 720)] })];
    renderWithProviders(<ArtistNextShowCard />);
    expect(screen.getByText(/You are not on a row yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open run of show/ })).toBeInTheDocument();
  });
});
