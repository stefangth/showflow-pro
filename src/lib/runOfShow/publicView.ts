import type { RunOfShowPublicSnapshot } from '@/data/runOfShow';
import type { RunOfShowViewRow } from './viewModel';
import { computeTimeline } from './timing';

/**
 * Rows of a public snapshot in the shape the read table renders. Rows are keyed by position
 * (the snapshot carries no ids) and never have artists. The anchor is a session start time, or
 * null for relative times only.
 */
export function publicViewRows(
  snapshot: RunOfShowPublicSnapshot,
  anchor: string | null,
): RunOfShowViewRow[] {
  const timed = snapshot.rows.map((r) => ({
    id: `p${r.position}`,
    kind: r.kind,
    durationSeconds: r.durationSeconds,
  }));
  const timeline = computeTimeline(timed, anchor);
  return snapshot.rows.map((row, i) => ({
    id: timed[i].id,
    kind: row.kind,
    title: row.title,
    durationSeconds: row.durationSeconds,
    startClock: timeline[i].startClock,
    offsetSeconds: timeline[i].offsetSeconds,
    cells: row.cells,
    artists: [],
  }));
}

/** The start time of the given session, or null when that session is not set. */
export function publicAnchor(snapshot: RunOfShowPublicSnapshot, session: number): string | null {
  return snapshot.sessions.find((s) => s.number === session)?.start ?? null;
}
