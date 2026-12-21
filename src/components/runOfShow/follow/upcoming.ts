import { isCallable, projectedStartMs, type LiveRow, type RunOfShowLiveState } from '@/lib/runOfShow/live';
import { myMoments } from '@/lib/runOfShow/myMoments';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

export type Upcoming = { title: string; at: number } | null;

/** The first callable row after the current one, at its projected start. */
export function upNext(live: RunOfShowLiveState, liveRows: LiveRow[], nowMs: number): Upcoming {
  const from = liveRows.findIndex((r) => r.id === live.currentRowId);
  if (from === -1) return null;
  for (const row of liveRows.slice(from + 1)) {
    if (!isCallable(row)) continue;
    const at = projectedStartMs(live, liveRows, row.id, nowMs);
    return at === null ? null : { title: row.title, at };
  }
  return null;
}

/** The viewer's first row after the current one, at its projected start. */
export function yourNext(
  rows: RunOfShowViewRow[],
  live: RunOfShowLiveState,
  liveRows: LiveRow[],
  myArtistId: string,
  nowMs: number,
): Upcoming {
  for (const m of myMoments(rows, myArtistId)) {
    if (m.rowId === live.currentRowId) continue;
    const at = projectedStartMs(live, liveRows, m.rowId, nowMs);
    if (at !== null) return { title: m.title, at };
  }
  return null;
}

