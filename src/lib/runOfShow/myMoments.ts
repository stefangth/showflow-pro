import type { MyRunOfShowDate } from '@/data/runOfShow';
import { anchorForSession } from './timing';
import { buildRunOfShowView, type RunOfShowViewRow } from './viewModel';

export type MyMoment = {
  rowId: string;
  title: string;
  /** "HH:MM", or null when the date has no session time to count from. */
  startClock: string | null;
  /** Seconds from the start of the running order. */
  offsetSeconds: number;
  durationSeconds: number | null;
  /** Names of the other artists on the same row, in view order (blank names dropped). */
  withNames: string[];
};

/**
 * The rows the artist is on, in running order: item rows only (a section or note has no
 * stage time). Built from the shared view model so times match the full view exactly.
 */
export function myMoments(rows: RunOfShowViewRow[], artistId: string): MyMoment[] {
  return rows
    .filter((r) => r.kind === 'item' && r.artists.some((a) => a.artistId === artistId))
    .map((r) => ({
      rowId: r.id,
      title: r.title,
      startClock: r.startClock,
      offsetSeconds: r.offsetSeconds,
      durationSeconds: r.durationSeconds,
      withNames: r.artists.filter((a) => a.artistId !== artistId && a.name !== '').map((a) => a.name),
    }));
}

/** Whole minutes for display ("12 min after the start"); rounds down, never negative. */
export function wholeMinutes(seconds: number | null): number {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.floor(seconds / 60);
}

/**
 * The view of one of the artist's dates (anchored on session 1, like the date tab) and the
 * artist's moments in it. `artistNames` fills co-artist names; leave it empty when only
 * times are needed.
 */
export function viewForMyDate(
  date: MyRunOfShowDate,
  artistId: string,
  artistNames: { artist_id: string; name: string }[] = [],
) {
  const anchor = anchorForSession(date, 1);
  const view = buildRunOfShowView({
    rows: date.rows,
    artistNames,
    bookedArtistIds: null,
    anchor,
    plannedMinutes: date.duration_minutes,
  });
  return { anchor, view, moments: myMoments(view.rows, artistId) };
}
