import type { RunOfShowViewRow } from './viewModel';

/** A person linked on the sheet, for the focus picker. */
export type LinkedPerson = { artistId: string; name: string };

/** Everyone named on an item row, once each, in running order. Names hidden from the reader are left out. */
export function linkedPeople(rows: readonly RunOfShowViewRow[]): LinkedPerson[] {
  const seen = new Map<string, LinkedPerson>();
  for (const r of rows) {
    if (r.kind !== 'item') continue;
    for (const a of r.artists) {
      if (a.name !== '' && !seen.has(a.artistId)) seen.set(a.artistId, { artistId: a.artistId, name: a.name });
    }
  }
  return [...seen.values()];
}

export type PersonSummary = {
  /** Their item rows. */
  rowIds: Set<string>;
  count: number;
  /** "HH:MM" of their first row when the sheet has an anchor. */
  firstClock: string | null;
  /** Seconds from the start to their first row; null when they are on no row. */
  firstOffset: number | null;
  /** Timed seconds across their rows. */
  seconds: number;
};

/** One person's rows on the sheet: how many, when they first go on and for how long in all. */
export function personSummary(rows: readonly RunOfShowViewRow[], artistId: string): PersonSummary {
  const mine = rows.filter((r) => r.kind === 'item' && r.artists.some((a) => a.artistId === artistId));
  const first = mine[0] ?? null;
  return {
    rowIds: new Set(mine.map((r) => r.id)),
    count: mine.length,
    firstClock: first?.startClock ?? null,
    firstOffset: first?.offsetSeconds ?? null,
    seconds: mine.reduce((sum, r) => sum + (r.timed && r.durationSeconds !== null ? r.durationSeconds : 0), 0),
  };
}

/** Where the focus pick is kept: one per viewer and sheet. */
export function focusStorageKey(viewerId: string | null, sheetId: string): string {
  return `showflow:ros-focus:${viewerId ?? 'anon'}:${sheetId}`;
}

/** The stored pick: an artist id, '' for Everyone, or null when nothing was picked yet. */
export function readFocus(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Keeps the pick; null stores Everyone. */
export function writeFocus(key: string, artistId: string | null): void {
  try {
    window.localStorage.setItem(key, artistId ?? '');
  } catch {
    // Private mode or a full store: the pick lasts for this visit only.
  }
}

/** Up to two initials for a chip's circle: "Marcus Bell" to "MB". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => w !== '')
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}
