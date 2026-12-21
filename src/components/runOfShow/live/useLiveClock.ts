import { formatClockIn } from '@/lib/dates';
import type { Tone } from '@/components/ui/tones';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import {
  elapsedSeconds,
  isCallable,
  itemRemainingSeconds,
  neighbourRowId,
  isUnscheduledRun,
  livePlannedEndMs,
  projectedEndMs,
  running,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';

const NO_PLAYED: ReadonlySet<string> = new Set();

/** Ahead or on time is confirmed, behind is waiting. */
export const RUNNING_TONE: Record<'ahead' | 'on' | 'behind', Tone> = { ahead: 'confirmed', on: 'confirmed', behind: 'waiting' };

/** Wall-clock time as HH:mm:ss in `zone`: the venue zone of the date (city, else workspace). */
export function venueClock(ms: number, zone: string): string {
  return formatClockIn(zone, new Date(ms), true);
}

/** Everything the live bar and the phone layout read from the live state, ticking on the server clock. */
export function useLiveClock({
  live,
  rows,
  plannedMinutes,
  offsetMs,
}: {
  live: RunOfShowLiveState;
  rows: LiveRow[];
  plannedMinutes: number | null;
  offsetMs: number;
}) {
  const now = useServerNow(offsetMs);

  const paused = live.state === 'paused';
  const current = live.currentRowId ? rows.find((r) => r.id === live.currentRowId) : undefined;
  const remaining = itemRemainingSeconds(live, rows, now);
  const elapsed = elapsedSeconds(live, now);
  const nextId = current ? neighbourRowId(rows, current.id, 'next', NO_PLAYED) : null;
  const next = nextId ? rows.find((r) => r.id === nextId) : undefined;
  const hasCallable = rows.some(isCallable);
  const canNext = current ? !!nextId : hasCallable;
  // The current row is the last one to call: Next has nowhere to go, so the show ends here.
  const isLast = !!current && !nextId;
  const canBack = current ? !!neighbourRowId(rows, current.id, 'back', NO_PLAYED) : hasCallable;

  const plannedEnd = livePlannedEndMs(live, plannedMinutes, rows);
  const projectedEnd = projectedEndMs(live, rows, now);
  const pace = running(projectedEnd, plannedEnd);

  const unscheduled = isUnscheduledRun(live);

  return { now, paused, current, remaining, elapsed, next, canNext, canBack, isLast, plannedEnd, projectedEnd, pace, unscheduled };
}
