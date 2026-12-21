import { dateKeyIn, wallClockToInstant } from '@/lib/timeZones';
import {
  elapsedSeconds,
  followState,
  isCallable,
  isRunning,
  itemRemainingSeconds,
  neighbourRowId,
  livePlannedEndMs,
  plannedEndMs,
  projectedEndMs,
  running,
  type LiveRow,
  type Running,
  type RunOfShowLiveState,
} from './live';

export type TimerPhase = 'before' | 'running' | 'lastMinute' | 'over' | 'paused' | 'idle' | 'ended';

export type TimerFace = {
  phase: TimerPhase;
  /** Null when titles are hidden or there is no current row. In before and idle, the first callable title. */
  title: string | null;
  /**
   * Remaining (running, lastMinute, paused: negative when a paused row is over), seconds past
   * (over), seconds to the planned start (before), null otherwise.
   */
  clockSeconds: number | null;
  /** 0..1 elapsed share of the current row. */
  progress: number | null;
  nextTitle: string | null;
  pace: Running | null;
  /** Before: the planned start. */
  startsAtMs: number | null;
  /** Ended: when the show ended. */
  endedAtMs: number | null;
};

const NO_PLAYED: ReadonlySet<string> = new Set();
const LAST_MINUTE_SECONDS = 60;

const EMPTY: Omit<TimerFace, 'phase'> = {
  title: null,
  clockSeconds: null,
  progress: null,
  nextTitle: null,
  pace: null,
  startsAtMs: null,
  endedAtMs: null,
};

/** Snapshot rows of a timer link (the callable rows) as the LiveRow shape live.ts works on. Ids are `p<position>`, as publicViewRows does. */
export function timerRowsToLiveRows(
  rows: ReadonlyArray<{ position: number; title: string; durationSeconds: number }>,
): LiveRow[] {
  return rows.map((r) => ({
    id: `p${r.position}`,
    kind: 'item',
    timed: true,
    durationSeconds: r.durationSeconds,
    title: r.title,
  }));
}

/**
 * The planned start of a run that is not live yet: the session's time on the show day in the
 * date's zone, the rule start_run_of_show_live applies at Go live. Null on any other day or with
 * no session time (the timer then has no countdown target).
 */
export function idlePlannedStartMs(input: {
  /** The show date, yyyy-mm-dd. */
  dateKey: string;
  /** The session's start, "HH:mm" or "HH:mm:ss"; null when not set. */
  sessionTime: string | null;
  zone: string;
  nowMs: number;
}): number | null {
  if (!input.sessionTime) return null;
  if (dateKeyIn(input.zone, new Date(input.nowMs)) !== input.dateKey) return null;
  return wallClockToInstant(input.dateKey, input.sessionTime, input.zone).getTime();
}

/**
 * The countdown target of a timer that is not live yet: the first set session whose start on
 * the show day (in the date's zone) is still ahead. Null when none is, so the timer shows idle
 * (approval item B) rather than counting to a start that has passed.
 */
export function nextSessionStartMs(input: {
  dateKey: string;
  /** Session starts in session order, null when not set. */
  sessionTimes: ReadonlyArray<string | null>;
  zone: string;
  nowMs: number;
}): number | null {
  for (const sessionTime of input.sessionTimes) {
    const start = idlePlannedStartMs({ dateKey: input.dateKey, sessionTime, zone: input.zone, nowMs: input.nowMs });
    if (start !== null && start > input.nowMs) return start;
  }
  return null;
}

/** What the speaker timer shows. One function drives the app timer and the share-link timer. */
export function timerFace(input: {
  state: RunOfShowLiveState | null;
  rows: LiveRow[];
  titleShown: boolean;
  plannedStartMs: number | null;
  plannedMinutes: number | null;
  nowMs: number;
}): TimerFace {
  const { rows, titleShown, nowMs } = input;
  const shown = (title: string | undefined | null) => (titleShown && title ? title : null);
  const state = input.state ? followState(input.state, nowMs) : null;
  const callable = rows.filter(isCallable);

  if (!state || state.state === 'idle') {
    const start = input.plannedStartMs;
    if (start !== null && start > nowMs) {
      return {
        ...EMPTY,
        phase: 'before',
        title: shown(callable[0]?.title),
        nextTitle: shown(callable[1]?.title),
        clockSeconds: Math.ceil((start - nowMs) / 1000),
        startsAtMs: start,
      };
    }
    return { ...EMPTY, phase: 'idle', title: shown(callable[0]?.title) };
  }

  if (state.state === 'ended') {
    return { ...EMPTY, phase: 'ended', endedAtMs: state.endedAt ? Date.parse(state.endedAt) : null };
  }

  const current = state.currentRowId ? rows.find((r) => r.id === state.currentRowId) : undefined;
  const remaining = itemRemainingSeconds(state, rows, nowMs);
  const nextId = current ? neighbourRowId(rows, current.id, 'next', NO_PLAYED) : null;
  const plannedEnd = state.plannedStartAt
    ? livePlannedEndMs(state, input.plannedMinutes, rows)
    : plannedEndMs(input.plannedStartMs, input.plannedMinutes, rows);
  const pace = running(projectedEndMs(state, rows, nowMs), plannedEnd);

  let phase: TimerPhase = 'running';
  if (isRunning(state) && state.state === 'paused') phase = 'paused';
  else if (remaining !== null && remaining < 0) phase = 'over';
  else if (remaining !== null && remaining > 0 && remaining <= LAST_MINUTE_SECONDS) phase = 'lastMinute';

  const planned = current ? (current.durationSeconds ?? 0) : 0;
  return {
    ...EMPTY,
    phase,
    title: shown(current?.title),
    clockSeconds: remaining === null ? null : phase === 'over' ? -remaining : remaining,
    progress: current && planned > 0 ? Math.min(1, elapsedSeconds(state, nowMs) / planned) : null,
    nextTitle: shown(rows.find((r) => r.id === nextId)?.title),
    pace,
  };
}

function clock(totalSeconds: number): string {
  const s = Math.abs(Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** "2:14", "+1:05" (over time), "12:40"; null when the face has no clock. */
export function formatTimerClock(face: TimerFace): string | null {
  if (face.clockSeconds === null) return null;
  return face.phase === 'over' || face.clockSeconds < 0 ? `+${clock(face.clockSeconds)}` : clock(face.clockSeconds);
}
