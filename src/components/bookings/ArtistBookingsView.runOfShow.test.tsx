import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

/**
 * The artist's Availability list links a booked date to its run of show from the status
 * cell, with the artist's first stage time when they are on a timed row.
 */

const ELIGIBLE = [
  {
    id: "d1",
    date: "2028-08-10",
    session_1: "19:00",
    session_2: null,
    session_3: null,
    status: "open",
    city_id: "c1",
    show_id: "s1",
    venue: "Stage 1",
    custom: null,
    show: { id: "s1", program: "Show A", sub_program: null, status: "active" },
  },
  {
    id: "d2",
    date: "2028-08-11",
    session_1: "19:00",
    session_2: null,
    session_3: null,
    status: "open",
    city_id: "c1",
    show_id: "s1",
    venue: "Stage 1",
    custom: null,
    show: { id: "s1", program: "Show A", sub_program: null, status: "active" },
  },
];

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

function seedClient(seed: Record<string, unknown>) {
  for (const key of Object.keys(client)) delete client[key];
  Object.assign(client, createFakeSupabase(seed as never));
}

vi.mock("@/hooks/useMyArtist", () => ({
  useMyArtist: () => ({ data: { id: "artist-1" } }),
}));
vi.mock("@/hooks/useArtistEligibleDates", () => ({
  useArtistEligibleDates: () => ({ data: ELIGIBLE, isLoading: false }),
}));

// Task 4 added a booking_flow gate around the whole list region; keep it on
// independently of hireOrdersEnabled so toggling hire_orders in these tests
// doesn't also hide the booking rows the assertions read.
const featureHolder = { hireOrdersEnabled: false };
vi.mock("@/hooks/useEntitlements", () => {
  const useFeature = (feature: string) =>
    feature === "hire_orders" ? featureHolder.hireOrdersEnabled : true;
  // ModuleGate reads useModuleGate; derive it from the same rule so the two stay in step.
  return { useFeature, useModuleGate: (f: string) => ({ allow: useFeature(f), pending: false }) };
});

vi.mock("react-router-dom", () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/editor/EditorContext", () => ({
  useColumnTemplate: () => ({
    orderedColumns: [
      { columnId: "show_dates.date", visible: true, order: 0 },
      { columnId: "_computed.my_status", visible: true, order: 1 },
    ],
    visibleCount: 2,
  }),
  useEditorConfig: () => ({ isEditorMode: false, getColumnLabel: (id: string) => id }),
}));
vi.mock("@/features/editor/useColumnHeaders", () => ({
  // Menu labels fall back to the header labels below.
  useColumnLabels: () => new Map(),
  useColumnHeaders: () => [
    { columnId: "show_dates.date", headerLabel: "Date" },
    { columnId: "_computed.my_status", headerLabel: "Status" },
  ],
}));
vi.mock("@/features/editor/ColumnLayoutEditor", () => ({ ColumnLayoutEditor: () => null }));
vi.mock("@/components/shows/ShowDateDetailSheet", () => ({ ShowDateDetailSheet: () => null }));

vi.mock("@/hooks/useBookingFlow", () => ({
  useBookingFlow: () => ({ data: undefined }),
  useReferenceField: () => ({ reference: { source: "show" }, customFieldKey: null }),
}));


const rosHolder: { data: unknown[] } = { data: [] };
vi.mock("@/hooks/useMyRunOfShowDates", () => ({
  useMyRunOfShowDates: () => ({ data: rosHolder.data, artistId: "artist-1" }),
}));

const rosDate = (showDateId: string, artistIds: string[]) => ({
  showDateId, date: "2028-08-10", session_1: "19:30:00", session_2: null, session_3: null,
  duration_minutes: null, venue: "Stage 1", show: null, bookingStatus: "confirmed",
  sheet: { id: `sheet-${showDateId}`, updated_at: "2028-08-01T10:00:00Z" },
  rows: [
    { id: "r1", kind: "item", title: "Welcome", duration_seconds: 720, artistIds: [], cells: {}, position: 0 },
    { id: "r2", kind: "item", title: "Opening", duration_seconds: 360, artistIds, cells: {}, position: 1 },
  ],
});

import { ArtistBookingsView } from "./ArtistBookingsView";

// These tests render without an auth provider: the workspace type falls back to production.
vi.mock("@/hooks/useOrgKind", () => ({ useOrgKind: () => "production" }));

function seedBooked() {
  seedClient({
    bookings: [
      {
        when: { artist_id: "artist-1" },
        data: [{ show_date_id: "d1", status: "confirmed", is_understudy: false, show_date: null }],
        error: null,
      },
    ],
  });
}

describe("ArtistBookingsView run of show link", () => {
  it("links to the run of show with the artist's first stage time", async () => {
    rosHolder.data = [rosDate("d1", ["artist-1"])];
    seedBooked();
    renderWithProviders(<ArtistBookingsView />);
    const time = await screen.findByText("19:42");
    const link = time.closest("a");
    expect(link?.getAttribute("href")).toBe("/run-of-show/d1");
    expect(link?.textContent).toBe("Run of show · on at 19:42");
    expect(screen.getAllByRole("link", { name: /Run of show/ })).toHaveLength(1);
  });

  it("links without a time when the artist is on no row", async () => {
    rosHolder.data = [rosDate("d1", [])];
    seedBooked();
    renderWithProviders(<ArtistBookingsView />);
    const link = await screen.findByRole("link", { name: "Run of show" });
    expect(link.getAttribute("href")).toBe("/run-of-show/d1");
  });

  it("shows no link for a date without a run of show", async () => {
    rosHolder.data = [];
    seedBooked();
    renderWithProviders(<ArtistBookingsView />);
    await screen.findByText("10/08/2028");
    expect(screen.queryByRole("link", { name: /Run of show/ })).not.toBeInTheDocument();
  });
});
