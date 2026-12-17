import {
  elapsedSeconds,
  followStatuses,
  isRunning,
  itemRemainingSeconds,
  projectedEndMs,
  running,
  type LiveRow,
  type RowLiveStatus,
  type RunOfShowLiveState,
  type Running,
} from '@/lib/runOfShow/live';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

/** What a follow table or list needs to mark its rows (RunOfShowReadTable's `follow` prop). */
export type FollowRowProps = {
  statuses: Map<string, RowLiveStatus>;
  /** Share of the current row's planned length already played, 0 to 1. */
  progress: number;
  /** Seconds left on the current row (negative when over time), or null with no countdown. */
  currentRemaining: number | null;
  /**
   * How the current row looks. `progress` (default, the phone artboard): a fill as wide as its
   * progress and its countdown as the length. `highlight` (the date tab artboard): a full-width
   * accent tint and its planned length, no fill, no countdown.
   */
  currentStyle?: 'progress' | 'highlight';
};

export type FollowTiming = {
  current: LiveRow | null;
  remaining: number | null;
  projectedEnd: number | null;
  pace: Running | null;
  progress: number;
};

/**
 * The timing a follow view shows. There is no countdown (and so no projected end and no pace)
 * when the run is not live or paused, when the current row is not in `rows` (Review Focus 5),
 * or when the current start is withheld because the link hides Time and Length (Decision 11).
 */
export function followTiming(
  live: RunOfShowLiveState,
  rows: LiveRow[],
  nowMs: number,
  plannedEnd: number | null,
): FollowTiming {
  const current = isRunning(live) && live.currentRowId ? (rows.find((r) => r.id === live.currentRowId) ?? null) : null;
  const remaining = current && live.currentStartedAt ? itemRemainingSeconds(live, rows, nowMs) : null;
  const projectedEnd = remaining === null ? null : projectedEndMs(live, rows, nowMs);
  const length = current?.durationSeconds ?? 0;
  const progress = remaining === null || length <= 0 ? 0 : Math.min(1, elapsedSeconds(live, nowMs) / length);
  return { current, remaining, projectedEnd, pace: running(projectedEnd, plannedEnd), progress };
}

/** The read table's `follow` prop for this moment. */
export function followRowProps(live: RunOfShowLiveState, rows: LiveRow[], nowMs: number): FollowRowProps {
  const { remaining, progress } = followTiming(live, rows, nowMs, null);
  return { statuses: followStatuses(rows, live), progress, currentRemaining: remaining };
}

/** A view row as the live math reads it. */
export function toLiveRow(row: RunOfShowViewRow): LiveRow {
  return { id: row.id, kind: row.kind, timed: row.timed, durationSeconds: row.durationSeconds, title: row.title };
}
