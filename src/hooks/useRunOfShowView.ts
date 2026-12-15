import { useMemo } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { useBookedArtistsForDate, useRunOfShow, useRunOfShowArtistNames } from "@/hooks/useRunOfShow";
import { buildRunOfShowView } from "@/lib/runOfShow/viewModel";

/**
 * The read view of a date's run of show, shared by the cockpit tab and the editor page:
 * the sheet query, artist names, and the view model (clock times, totals, delta).
 * Booked-artist lookup is staff-only (an artist cannot read other artists' bookings), so
 * for an artist every linked artist counts as still booked.
 */
export function useRunOfShowView(args: {
  showDateId: string;
  anchor: string | null;
  plannedMinutes: number | null;
  /** Nothing is fetched until this is true (the viewer may not read the sheet otherwise). */
  enabled?: boolean;
}) {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("producer");
  const enabled = args.enabled ?? true;

  const sheetQuery = useRunOfShow(enabled ? args.showDateId : null);
  const sheet = sheetQuery.data?.sheet ?? null;
  const rows = sheetQuery.data?.rows;
  const namesQuery = useRunOfShowArtistNames(sheet?.id);
  const bookedQuery = useBookedArtistsForDate(enabled && isStaff ? args.showDateId : null);

  const bookedIds = useMemo(
    () => (isStaff && bookedQuery.data ? new Set(bookedQuery.data.map((b) => b.artistId)) : null),
    [isStaff, bookedQuery.data],
  );

  const view = useMemo(
    () =>
      buildRunOfShowView({
        rows: rows ?? [],
        artistNames: namesQuery.data ?? [],
        bookedArtistIds: bookedIds,
        anchor: args.anchor,
        plannedMinutes: args.plannedMinutes,
      }),
    [rows, namesQuery.data, bookedIds, args.anchor, args.plannedMinutes],
  );

  return {
    sheetQuery,
    sheet,
    rows,
    view,
    isStaff,
    booked: bookedQuery.data ?? [],
    showArtists: isStaff || (namesQuery.data ?? []).length > 0,
  };
}
