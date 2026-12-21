import { afterEach, describe, it, expect, vi } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

/**
 * Columns that fit the list width (2026-12-21), on the harness of the past-booking
 * regression test below it in the folder. Original note:
 *
 * Plan B Task 2 — regression test for the July 31 bug: an artist's past
 * `soft_booked` booking was invisible on this view because
 * `useArtistEligibleDates` only returns UPCOMING show_dates, and the view had
 * nothing else feeding it past dates. `fetchMyActiveBookedDates` merges the
 * artist's past active bookings in, and the artist view now defaults to All
 * time, so a past hold surfaces by default (grayed via PAST_DATE_TINT) — an
 * artist always sees where they are booked — while switching to Upcoming hides it.
 */

// No upcoming eligible dates at all — isolates the merged past-booking row.
const ELIGIBLE: unknown[] = [];

const PAST_DATE = "2026-01-15"; // strictly before the real system clock's "today"

// The list's measured width; 0 = not measured, so nothing hides.
const widthMock = vi.hoisted(() => ({ value: 0 }));
vi.mock("@/hooks/useElementWidth", () => ({ useElementWidth: () => [() => {}, widthMock.value] }));

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
Object.assign(
  client,
  createFakeSupabase({
    // Backs two reads on `bookings`: fetchMyCancelledDateBookings (filters this
    // row out client-side because the joined show_date.status below is "open",
    // not "cancelled") and fetchMyActiveBookedDates (needs the show_date join;
    // also now the sole source of `bookingByDateId`, since Plan B Task 5
    // removed the view's separate flat `myBookings` query). One seeded row
    // serves both since the fake matches on `.eq()` args only, not on select
    // shape or `.neq()`.
    bookings: [
      {
        when: { artist_id: "artist-1" },
        data: [
          {
            show_date_id: "d-past",
            status: "soft_booked",
            is_understudy: false,
            show_date: {
              id: "d-past",
              date: PAST_DATE,
              venue: "Old Hall",
              session_1: "19:00:00",
              session_2: null,
              session_3: null,
              status: "open",
              show: { program: "Show A", sub_program: null },
            },
          },
        ],
        error: null,
      },
    ],
  }),
);

// useMyRunOfShowDates reads the org's run of show settings through useAuth; this suite renders
// without an AuthProvider, so the settings hook answers its defaults.
vi.mock("@/hooks/useRunOfShowSettings", () => ({
  useRunOfShowSettings: () => ({
    settings: { columns: null, defaults: { itemSeconds: 300, shareExpiry: "day_after" }, shareLinks: true, artistAccess: true },
    isLoading: false,
  }),
}));
vi.mock("@/hooks/useMyArtist", () => ({
  useMyArtist: () => ({ data: { id: "artist-1" } }),
}));
vi.mock("@/hooks/useArtistEligibleDates", () => ({
  useArtistEligibleDates: () => ({ data: ELIGIBLE, isLoading: false }),
}));
vi.mock("@/hooks/useEntitlements", () => {
  const useFeature = () => true;
  return { useFeature, useModuleGate: () => ({ allow: true, pending: false }) };
});
vi.mock("@/hooks/useHireOrders", () => ({
  useMyHireOrders: () => ({ data: [] }),
}));
vi.mock("@/hooks/useBookingFlow", () => ({
  useBookingFlow: () => ({ data: undefined }),
  useReferenceField: () => ({ reference: { source: "show" }, customFieldKey: null }),
}));

vi.mock("react-router-dom", () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode }) => (
    <a href={to} {...rest}>{children}</a>
  ),
}));

vi.mock("@/features/editor/EditorContext", () => ({
  useColumnTemplate: () => ({
    orderedColumns: [
      { columnId: "show_dates.date", visible: true, order: 0 },
      { columnId: "shows.program", visible: true, order: 1 },
      { columnId: "show_dates.venue", visible: true, order: 2 },
      { columnId: "show_dates.session_1", visible: true, order: 3 },
      { columnId: "_computed.my_status", visible: true, order: 4 },
    ],
    visibleCount: 5,
  }),
  useEditorConfig: () => ({ isEditorMode: false, getColumnLabel: (id: string) => id }),
}));
vi.mock("@/features/editor/useColumnHeaders", () => ({
  // Menu labels fall back to the header labels below.
  useColumnLabels: () => new Map(),
  useColumnHeaders: () => [
    { columnId: "show_dates.date", headerLabel: "Date" },
    { columnId: "shows.program", headerLabel: "Production" },
    { columnId: "show_dates.venue", headerLabel: "Venue" },
    { columnId: "show_dates.session_1", headerLabel: "Start" },
    { columnId: "_computed.my_status", headerLabel: "Status" },
  ],
}));
vi.mock("@/features/editor/ColumnLayoutEditor", () => ({ ColumnLayoutEditor: () => null }));

// A minimal stand-in that reports whether/what it was opened with, so the
// "still clickable" assertion can verify the row's onClick actually fired.
vi.mock("@/components/shows/ShowDateDetailSheet", () => ({
  ShowDateDetailSheet: ({ showDateId, open }: { showDateId: string | null; open: boolean }) => (
    <div data-testid="detail-sheet" data-show-date-id={showDateId ?? ""} data-open={String(open)} />
  ),
}));

import { ArtistBookingsView } from "./ArtistBookingsView";

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

describe("ArtistBookingsView columns", () => {
  afterEach(() => {
    widthMock.value = 0;
    vi.restoreAllMocks();
  });

  /** A cell sticks only inside a list that says it overflows. */
  const stuck = (cell: Element | null | undefined) =>
    !!cell && cell.className.includes("group-data-[overflow=true]/list:sticky") && !!cell.closest('[data-overflow="true"]');

  it("folds the venue under the production name on a narrow list", async () => {
    widthMock.value = 520;
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    expect(screen.queryByRole("columnheader", { name: "Venue" })).not.toBeInTheDocument();
    const venue = screen.getByText("Old Hall");
    expect(venue.closest("td")).toHaveTextContent("Show A");
    expect(screen.getByRole("button", { name: /hidden to fit/ })).toBeInTheDocument();
  });

  it("ticking Venue brings the column back and pins the date while the table scrolls", async () => {
    widthMock.value = 520;
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    fireEvent.click(screen.getByRole("button", { name: /^Columns/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Venue" }));
    expect(screen.getByRole("columnheader", { name: "Venue" })).toBeInTheDocument();
    expect(screen.getByText("15/01/2026").closest("td")?.className).toContain("group-data-[overflow=true]/list:sticky");
  });

  it("leaves pinning to the table's own measure: a narrow estimate alone pins nothing", async () => {
    widthMock.value = 520;
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    fireEvent.click(screen.getByRole("button", { name: /^Columns/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Venue" }));
    expect(stuck(screen.getByText("15/01/2026").closest("td"))).toBe(false);
  });

  it("pins the date when the table measures wider than its box", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(520);
    widthMock.value = 520;
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    expect(stuck(screen.getByText("15/01/2026").closest("td"))).toBe(true);
  });

  it("spans the empty state across exactly the header's cells when columns are hidden", async () => {
    // No bookings at all, so the list shows its empty row.
    const seeded = { ...client };
    Object.assign(client, createFakeSupabase({ bookings: [{ when: { artist_id: "artist-1" }, data: [], error: null }] }));
    try {
      widthMock.value = 520; // the venue steps aside
      renderWithProviders(<ArtistBookingsView />);
      fireEvent.click(await screen.findByRole("button", { name: /^Columns/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Status" }));
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      const empty = (await screen.findByText(/no dates/i)).closest("td")!;
      const headerCells = screen.getAllByRole("columnheader");
      expect(screen.queryByRole("columnheader", { name: "Venue" })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "Status" })).not.toBeInTheDocument();
      expect(empty.colSpan).toBe(headerCells.length);
    } finally {
      Object.assign(client, seeded);
    }
  });

  it("shows every column on a wide list, date not pinned", async () => {
    widthMock.value = 1400;
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    for (const name of ["Date", "Production", "Venue", "Start", "Status"]) {
      expect(screen.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(stuck(screen.getByText("15/01/2026").closest("td"))).toBe(false);
  });

  it("ticking the last hidden column from the header chip keeps its menu open", async () => {
    widthMock.value = 600; // venue alone steps aside (folded)
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("15/01/2026");
    fireEvent.click(screen.getByRole("button", { name: /hidden to fit/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Venue" }));
    expect(screen.getByRole("columnheader", { name: "Venue" })).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
