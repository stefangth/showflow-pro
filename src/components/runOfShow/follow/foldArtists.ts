import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

/** How many names a phone card spells out before the rest fold into +N. */
export const CARD_NAMES = 2;

/**
 * A row's artists on one line of a phone card: the viewer first (as `you`), then the others in
 * view order, blank names dropped. Up to `max` names are spelled out and the rest are counted.
 */
export function foldArtists(
  artists: RunOfShowViewRow['artists'],
  myArtistId: string | null,
  you: string,
  max = CARD_NAMES,
): { names: string[]; more: number } {
  const mine = myArtistId !== null && artists.some((a) => a.artistId === myArtistId);
  const others = artists.filter((a) => a.artistId !== myArtistId && a.name !== '').map((a) => a.name);
  const all = mine ? [you, ...others] : others;
  const names = all.slice(0, Math.max(0, max));
  return { names, more: all.length - names.length };
}
