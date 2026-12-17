import { projectedStartMs, type LiveRow, type RunOfShowLiveState } from '@/lib/runOfShow/live';
import { myMoments } from '@/lib/runOfShow/myMoments';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

/** The viewer's next row at or after the current one, at its projected start; null when none is left. */
export function nextMoment(
  rows: RunOfShowViewRow[],
  liveRows: LiveRow[],
  live: RunOfShowLiveState,
  myArtistId: string,
  nowMs: number,
): { title: string; at: number } | null {
  for (const m of myMoments(rows, myArtistId)) {
    const at = projectedStartMs(live, liveRows, m.rowId, nowMs);
    if (at !== null) return { title: m.title, at };
  }
  return null;
}
