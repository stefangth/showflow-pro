/** A sheet of another date of the same show that can be copied into a date's run of show. */
export interface RunOfShowCopySource {
  sheetId: string;
  showDateId: string;
  date: string;
  venue: string | null;
  rowCount: number;
}

/** Trim, lowercase and collapse whitespace runs. Empty becomes null. */
export function normalizeVenue(venue: string | null): string | null {
  if (venue === null) return null;
  const normalized = venue.trim().toLowerCase().replace(/\s+/g, " ");
  return normalized === "" ? null : normalized;
}

/** Newest date first. Drops the target date and sheets without rows. */
export function sortCopySources(
  sources: RunOfShowCopySource[],
  targetShowDateId: string,
): RunOfShowCopySource[] {
  return sources
    .filter((s) => s.showDateId !== targetShowDateId && s.rowCount > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * The latest earlier date at the same venue (normalized), with rows. Null when there is
 * none, or when the target has no venue.
 */
export function suggestCopySource(
  sources: RunOfShowCopySource[],
  target: { showDateId: string; date: string; venue: string | null },
): RunOfShowCopySource | null {
  const venue = normalizeVenue(target.venue);
  if (venue === null) return null;
  return (
    sortCopySources(sources, target.showDateId).find(
      (s) => s.date < target.date && normalizeVenue(s.venue) === venue,
    ) ?? null
  );
}
