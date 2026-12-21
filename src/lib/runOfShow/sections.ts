import type { RunOfShowViewRow } from './viewModel';

/**
 * One block of the running order: a section and the rows under it, or the rows before the
 * first section (`id` null, `title` empty). Its span runs from its first row to the start of
 * the next block, so it counts only timed lengths, like the sheet total.
 */
export type SectionSpan = {
  /** The section row's id, or null for the rows before the first section. */
  id: string | null;
  title: string;
  /** Seconds from the start of the sheet. */
  startOffset: number;
  /** Timed seconds inside the block. */
  seconds: number;
  /** "HH:MM" when the sheet has an anchor, else null. */
  startClock: string | null;
  endClock: string | null;
  itemCount: number;
  noteCount: number;
};

export function addClock(hhmm: string, seconds: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = (((h * 60 + m) * 60 + seconds) % 86400 + 86400) % 86400;
  const minutes = Math.floor(total / 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The blocks of a sheet, in order. Rows before the first section form a block only when there are any. */
export function sectionSpans(rows: readonly RunOfShowViewRow[]): SectionSpan[] {
  const blocks: SectionSpan[] = [];
  let current: SectionSpan | null = null;
  for (const row of rows) {
    if (row.kind === 'section' || current === null) {
      current = {
        id: row.kind === 'section' ? row.id : null,
        title: row.kind === 'section' ? row.title : '',
        startOffset: row.offsetSeconds,
        seconds: 0,
        startClock: row.startClock,
        endClock: row.startClock,
        itemCount: 0,
        noteCount: 0,
      };
      blocks.push(current);
      if (row.kind === 'section') continue;
    }
    if (row.kind === 'note') current.noteCount += 1;
    if (row.kind === 'item') {
      current.itemCount += 1;
      if (row.timed && row.durationSeconds !== null) current.seconds += row.durationSeconds;
    }
  }
  for (const b of blocks) b.endClock = b.startClock === null ? null : addClock(b.startClock, b.seconds);
  return blocks;
}

/** The longest timed item length, for scaling the length bars. Zero when nothing is timed. */
export function longestItemSeconds(rows: readonly RunOfShowViewRow[]): number {
  return rows.reduce(
    (max, r) => (r.kind === 'item' && r.timed && r.durationSeconds !== null ? Math.max(max, r.durationSeconds) : max),
    0,
  );
}
