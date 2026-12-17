// GENERATED FILE. Do not edit.
// Source: src/lib/runOfShow/timing.ts
// Regenerate: npm run sync:mirrors
export type TimedRowInput = {
  id: string;
  kind: 'item' | 'section' | 'note';
  durationSeconds: number | null;
  /** False when an item is left out of timing. A missing flag means timed. */
  timed?: boolean;
};

export type TimedRow = {
  id: string;
  offsetSeconds: number;
  /** "HH:MM", or null when the sheet has no anchor time. */
  startClock: string | null;
};

const DAY_SECONDS = 86400;

/** Parses "HH:MM" or "HH:MM:SS" into seconds from midnight, or null when invalid. */
function parseAnchor(anchor: string | null): number | null {
  if (!anchor) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(anchor.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] === undefined ? 0 : Number(match[3]);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * The one definition of "not timed": an item row left out of timing. It keeps the clock time
 * it falls at but adds nothing, so it never pushes later rows and never counts in the total.
 * Sections and notes have no length, so they are never "not timed".
 */
export function isUntimed(row: Pick<TimedRowInput, 'kind' | 'timed'>): boolean {
  return row.kind === 'item' && row.timed === false;
}

function rowSeconds(row: TimedRowInput): number {
  if (row.kind !== 'item' || isUntimed(row)) return 0;
  const value = row.durationSeconds;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function clockAt(anchorSeconds: number, offsetSeconds: number): string {
  const total = (((anchorSeconds + offsetSeconds) % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  const minutes = Math.floor(total / 60);
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

export function computeTimeline(rows: TimedRowInput[], anchor: string | null): TimedRow[] {
  const anchorSeconds = parseAnchor(anchor);
  let offset = 0;
  return rows.map((row) => {
    const timed: TimedRow = {
      id: row.id,
      offsetSeconds: offset,
      startClock: anchorSeconds === null ? null : clockAt(anchorSeconds, offset),
    };
    offset += rowSeconds(row);
    return timed;
  });
}

export function totalSeconds(rows: TimedRowInput[]): number {
  return rows.reduce((sum, row) => sum + rowSeconds(row), 0);
}

/** How many item rows are left out of timing. */
export function untimedCount(rows: TimedRowInput[]): number {
  return rows.filter(isUntimed).length;
}

export function planDelta(
  totalSecs: number,
  plannedMinutes: number | null,
): { deltaSeconds: number; state: 'over' | 'under' | 'on' } | null {
  if (plannedMinutes === null) return null;
  const deltaSeconds = totalSecs - plannedMinutes * 60;
  const state = deltaSeconds > 0 ? 'over' : deltaSeconds < 0 ? 'under' : 'on';
  return { deltaSeconds, state };
}

/** "m:ss" under an hour, "h:mm:ss" from one hour. Negative input formats its absolute value. */
export function formatDuration(seconds: number): string {
  const total = Math.floor(Math.abs(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
}

export function anchorForSession(
  showDate: { session_1: string | null; session_2: string | null; session_3: string | null },
  session: 1 | 2 | 3,
): string | null {
  const value =
    session === 1 ? showDate.session_1 : session === 2 ? showDate.session_2 : showDate.session_3;
  return value || null;
}
