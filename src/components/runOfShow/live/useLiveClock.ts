import type { Tone } from '@/components/ui/tones';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import {
  elapsedSeconds,
  isCallable,
  itemRemainingSeconds,
  neighbourRowId,
  plannedEndMs,
  projectedEndMs,
  running,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';

const NO_PLAYED: ReadonlySet<string> = new Set();

/** Wall-clock time in Europe/Berlin as HH:mm:ss (Decision 10). */
const BERLIN_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Ahead or on time is confirmed, behind is waiting. */
export const RUNNING_TONE: Record<'ahead' | 'on' | 'behind', Tone> = { ahead: 'confirmed', on: 'confirmed', behind: 'waiting' };

export function berlinClock(ms: number): string {
  return BERLIN_CLOCK.format(new Date(ms));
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
  const canBack = current ? !!neighbourRowId(rows, current.id, 'back', NO_PLAYED) : hasCallable;

  const plannedEnd = plannedEndMs(live.plannedStartAt ? Date.parse(live.plannedStartAt) : null, plannedMinutes, rows);
  const projectedEnd = projectedEndMs(live, rows, now);
  const pace = running(projectedEnd, plannedEnd);

  return { now, paused, current, remaining, elapsed, next, canNext, canBack, plannedEnd, projectedEnd, pace };
}
