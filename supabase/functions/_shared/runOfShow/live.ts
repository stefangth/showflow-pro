// GENERATED FILE. Do not edit.
// Source: src/lib/runOfShow/live.ts
// Regenerate: npm run sync:mirrors
import { computeTimeline, isUntimed, totalSeconds } from './timing.ts';

export type LiveStateName = 'idle' | 'live' | 'paused' | 'ended';

export type RunOfShowLiveState = {
  sheetId: string;
  state: LiveStateName;
  currentRowId: string | null;
  currentStartedAt: string | null;
  pausedAt: string | null;
  pausedSeconds: number;
  showStartedAt: string | null;
  plannedStartAt: string | null;
  endedAt: string | null;
  callerUserId: string | null;
  stepSeq: number;
  keepTimes: boolean;
  runId: string | null;
  session: 1 | 2 | 3 | null;
  /** Null in the idle default for a sheet that never went live. */
  updatedAt: string | null;
  /** Written only by start, step, pause, resume and take over (Decision 11). */
  lastActivityAt: string | null;
  /** Joined at read time, never stored. */
  callerName: string | null;
};

export type LiveRow = {
  id: string;
  kind: 'item' | 'section' | 'note';
  timed: boolean;
  durationSeconds: number | null;
  title: string;
};

export type LiveLogEntry = {
  rowId: string | null;
  startedAt: string;
  endedAt: string | null;
  pausedSeconds: number;
};

export type Running = { state: 'ahead' | 'on' | 'behind'; seconds: number };

export type RowLiveStatus = 'done' | 'current' | 'next' | 'upcoming' | 'passive';

/** Within this many seconds of the plan counts as on time. */
const ON_TIME_SECONDS = 10;

/** A row the caller can be "on": a timed item. Everything else is skipped by Next and Back. */
export function isCallable(row: LiveRow): boolean {
  return row.kind === 'item' && !isUntimed(row);
}

function plannedSeconds(row: LiveRow): number {
  return isCallable(row) ? (row.durationSeconds ?? 0) : 0;
}

export function isRunning(s: Pick<RunOfShowLiveState, 'state'>): boolean {
  return s.state === 'live' || s.state === 'paused';
}

/**
 * The row Next or Back goes to, in today's position order. With no current row (deleted, or
 * before the first step) Next is the first callable row not yet played and Back the last
 * callable row that was played.
 */
export function neighbourRowId(
  rows: LiveRow[],
  currentId: string | null,
  dir: 'next' | 'back',
  playedIds: ReadonlySet<string>,
): string | null {
  const index = currentId === null ? -1 : rows.findIndex((r) => r.id === currentId);
  if (index === -1) {
    if (dir === 'next') return rows.find((r) => isCallable(r) && !playedIds.has(r.id))?.id ?? null;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (isCallable(rows[i]) && playedIds.has(rows[i].id)) return rows[i].id;
    }
    return null;
  }
  if (dir === 'next') {
    for (let i = index + 1; i < rows.length; i++) if (isCallable(rows[i])) return rows[i].id;
    return null;
  }
  for (let i = index - 1; i >= 0; i--) if (isCallable(rows[i])) return rows[i].id;
  return null;
}

/** A run with no activity for this long counts as abandoned (Decision 11). */
export const ABANDONED_AFTER_MS = 12 * 60 * 60 * 1000;

/**
 * Live or paused with no activity for 12 hours or more (or none recorded). Mirrors
 * run_of_show_live_running in 20261217010000_run_of_show_live.sql, which counts a run as
 * running only while last_activity_at > now() - 12 hours. run_of_show_live_state still
 * returns such a run as stored, so the client reads it through normaliseAbandoned.
 */
export function isAbandoned(s: RunOfShowLiveState, serverNowMs: number): boolean {
  if (!isRunning(s)) return false;
  if (!s.lastActivityAt) return true;
  return Date.parse(s.lastActivityAt) <= serverNowMs - ABANDONED_AFTER_MS;
}

/** An abandoned run reads as ended at its last activity, with no current row; any other state is returned as is. */
export function normaliseAbandoned(s: RunOfShowLiveState, serverNowMs: number): RunOfShowLiveState {
  if (!isAbandoned(s, serverNowMs)) return s;
  return {
    ...s,
    state: 'ended',
    currentRowId: null,
    currentStartedAt: null,
    pausedAt: null,
    endedAt: s.lastActivityAt,
  };
}

/** Seconds on the current row, frozen at `pausedAt` while paused. Never negative. */
export function elapsedSeconds(s: RunOfShowLiveState, nowMs: number): number {
  if (!isRunning(s) || !s.currentStartedAt) return 0;
  const start = Date.parse(s.currentStartedAt);
  const end = s.state === 'paused' && s.pausedAt ? Date.parse(s.pausedAt) : nowMs;
  return Math.max(0, Math.floor((end - start) / 1000) - s.pausedSeconds);
}

/** Planned length of the current row minus elapsed. Negative when over time, null with no current row. */
export function itemRemainingSeconds(
  s: RunOfShowLiveState,
  rows: LiveRow[],
  nowMs: number,
): number | null {
  const current = s.currentRowId ? rows.find((r) => r.id === s.currentRowId) : undefined;
  if (!current) return null;
  return plannedSeconds(current) - elapsedSeconds(s, nowMs);
}

/** Planned start plus the planned length, or plus the timed total when there is no planned length. */
export function plannedEndMs(
  plannedStartMs: number | null,
  plannedMinutes: number | null,
  rows: LiveRow[],
): number | null {
  if (plannedStartMs === null) return null;
  const seconds = plannedMinutes !== null ? plannedMinutes * 60 : totalSeconds(rows);
  return plannedStartMs + seconds * 1000;
}

/**
 * True for a run with no slot of its own, such as a rehearsal on a day that is not the show's
 * day: the server then stamps planned_start_at with the same now() as show_started_at.
 */
export function isUnscheduledRun(s: Pick<RunOfShowLiveState, 'plannedStartAt' | 'showStartedAt'>): boolean {
  if (!s.plannedStartAt || !s.showStartedAt) return false;
  return Date.parse(s.plannedStartAt) === Date.parse(s.showStartedAt);
}

/**
 * The planned end the live views read pace against. A run with no slot of its own paces by
 * the planned row lengths: the date's planned length belongs to the show's own slot.
 */
export function livePlannedEndMs(
  s: Pick<RunOfShowLiveState, 'plannedStartAt' | 'showStartedAt'>,
  plannedMinutes: number | null,
  rows: LiveRow[],
): number | null {
  const start = s.plannedStartAt ? Date.parse(s.plannedStartAt) : null;
  return plannedEndMs(start, isUnscheduledRun(s) ? null : plannedMinutes, rows);
}

/**
 * `nowMs` snapped back to the last whole second of the current row's clock. Elapsed time is
 * counted in whole seconds from the row's start, so a projection built on the raw now would
 * carry the sub-second offset and flip a second whenever the tick lands either side of it.
 */
function rowAlignedNow(s: RunOfShowLiveState, nowMs: number): number {
  if (!s.currentStartedAt) return nowMs;
  const start = Date.parse(s.currentStartedAt);
  if (Number.isNaN(start)) return nowMs;
  const offset = (((nowMs - start) % 1000) + 1000) % 1000;
  return nowMs - offset;
}

/**
 * When the show ends if every remaining row runs to plan. Null when nothing is live or no row
 * is current (what is left is then unknown here).
 */
export function projectedEndMs(
  s: RunOfShowLiveState,
  rows: LiveRow[],
  nowMs: number,
): number | null {
  if (!isRunning(s)) return null;
  const remaining = itemRemainingSeconds(s, rows, nowMs);
  if (remaining === null) return null;
  const index = rows.findIndex((r) => r.id === s.currentRowId);
  const after = rows.slice(index + 1).reduce((sum, r) => sum + plannedSeconds(r), 0);
  return rowAlignedNow(s, nowMs) + (Math.max(remaining, 0) + after) * 1000;
}

export function running(projectedMs: number | null, plannedMs: number | null): Running | null {
  if (projectedMs === null || plannedMs === null) return null;
  const diff = Math.round((projectedMs - plannedMs) / 1000);
  const seconds = Math.abs(diff);
  if (seconds <= ON_TIME_SECONDS) return { state: 'on', seconds };
  return { state: diff > 0 ? 'behind' : 'ahead', seconds };
}

export function rowLiveStatuses(
  rows: LiveRow[],
  s: RunOfShowLiveState,
  playedIds: ReadonlySet<string>,
): Map<string, RowLiveStatus> {
  const out = new Map<string, RowLiveStatus>();
  const active = isRunning(s);
  const currentIndex = s.currentRowId ? rows.findIndex((r) => r.id === s.currentRowId) : -1;
  const hasCurrent = active && currentIndex !== -1;
  const nextId = active ? neighbourRowId(rows, hasCurrent ? s.currentRowId : null, 'next', playedIds) : null;

  rows.forEach((row, i) => {
    if (!isCallable(row)) out.set(row.id, 'passive');
    else if (hasCurrent && i === currentIndex) out.set(row.id, 'current');
    else if (row.id === nextId) out.set(row.id, 'next');
    else if (s.state !== 'idle' && playedIds.has(row.id) && (!hasCurrent || i < currentIndex))
      out.set(row.id, 'done');
    else out.set(row.id, 'upcoming');
  });
  return out;
}

/** Sum of every play of the row (Back logs a new play), open entry up to now, minus paused time. */
export function actualSeconds(rowId: string, log: LiveLogEntry[], nowMs: number): number | null {
  const entries = log.filter((e) => e.rowId === rowId);
  if (entries.length === 0) return null;
  return entries.reduce((sum, e) => {
    const end = e.endedAt ? Date.parse(e.endedAt) : nowMs;
    const seconds = Math.floor((end - Date.parse(e.startedAt)) / 1000) - e.pausedSeconds;
    return sum + Math.max(0, seconds);
  }, 0);
}

export function planStrip(input: {
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
}): {
  plannedStart: string | null;
  plannedLengthSeconds: number | null;
  plannedEnd: string | null;
  timedRows: number;
  timedTotalSeconds: number;
} {
  const timedTotalSeconds = totalSeconds(input.rows);
  const plannedLengthSeconds = input.plannedMinutes === null ? null : input.plannedMinutes * 60;
  // Two probe rows reuse computeTimeline's anchor parsing and midnight wrap for start and end.
  const [start, end] = computeTimeline(
    [
      { id: 'start', kind: 'item', durationSeconds: plannedLengthSeconds ?? timedTotalSeconds },
      { id: 'end', kind: 'item', durationSeconds: 0 },
    ],
    input.anchor,
  );
  return {
    plannedStart: start.startClock,
    plannedLengthSeconds,
    plannedEnd: end.startClock,
    timedRows: input.rows.filter(isCallable).length,
    timedTotalSeconds,
  };
}

/**
 * What a follow view shows. An abandoned run reads as ended at its last activity (B1 decision 11,
 * via normaliseAbandoned). A run that was ended explicitly reads as idle for good once the end is
 * more than 12 hours old; an abandoned run never takes that second step.
 */
export function followState(s: RunOfShowLiveState, serverNowMs: number): RunOfShowLiveState {
  const normalised = normaliseAbandoned(s, serverNowMs);
  if (s.state === 'ended' && s.endedAt && serverNowMs - Date.parse(s.endedAt) > ABANDONED_AFTER_MS) {
    return {
      ...normalised,
      state: 'idle',
      currentRowId: null,
      currentStartedAt: null,
      pausedAt: null,
      pausedSeconds: 0,
      showStartedAt: null,
      endedAt: null,
    };
  }
  return normalised;
}

/** Callable rows before the current one (Decision 5). Empty when there is no current row in `rows`. */
export function derivedPlayedIds(rows: LiveRow[], currentId: string | null): Set<string> {
  const out = new Set<string>();
  const index = currentId === null ? -1 : rows.findIndex((r) => r.id === currentId);
  if (index === -1) return out;
  for (let i = 0; i < index; i++) if (isCallable(rows[i])) out.add(rows[i].id);
  return out;
}

/** Row statuses for a follow view, where done is position based because the log is not readable. */
export function followStatuses(rows: LiveRow[], s: RunOfShowLiveState): Map<string, RowLiveStatus> {
  return rowLiveStatuses(rows, s, derivedPlayedIds(rows, isRunning(s) ? s.currentRowId : null));
}

/**
 * When `rowId` starts if everything runs to plan: now plus the current row's remaining time (never
 * negative) plus the planned length of the rows strictly between. The current row itself returns
 * its recorded start; rows before it, unknown rows and a run that is not live or paused return null.
 */
export function projectedStartMs(
  s: RunOfShowLiveState,
  rows: LiveRow[],
  rowId: string,
  nowMs: number,
): number | null {
  if (!isRunning(s)) return null;
  const remaining = itemRemainingSeconds(s, rows, nowMs);
  if (remaining === null) return null;
  const currentIndex = rows.findIndex((r) => r.id === s.currentRowId);
  const targetIndex = rows.findIndex((r) => r.id === rowId);
  if (targetIndex === -1 || targetIndex < currentIndex) return null;
  if (targetIndex === currentIndex) return s.currentStartedAt ? Date.parse(s.currentStartedAt) : null;
  const between = rows.slice(currentIndex + 1, targetIndex).reduce((sum, r) => sum + plannedSeconds(r), 0);
  return rowAlignedNow(s, nowMs) + (Math.max(remaining, 0) + between) * 1000;
}

/**
 * The tab window (Decision 14): the last done callable row, the current row and the next two
 * callable rows. With no current row, the first three callable rows.
 */
export function followWindow(rows: LiveRow[], currentId: string | null): string[] {
  const index = currentId === null ? -1 : rows.findIndex((r) => r.id === currentId);
  if (index === -1) return rows.filter(isCallable).slice(0, 3).map((r) => r.id);
  const before = rows.slice(0, index).filter(isCallable).slice(-1);
  const after = rows.slice(index + 1).filter(isCallable).slice(0, 2);
  return [...before, rows[index], ...after].map((r) => r.id);
}

/**
 * Poll cadence (seconds) of the follow read and the public page: the one source of truth. The
 * public page's PUBLIC_POLL_SECONDS and PUBLIC_LIVE_POLL_SECONDS (publicView.ts) are these.
 */
export const LIVE_POLL_SECONDS = 5;
export const IDLE_POLL_SECONDS = 30;

/** LIVE_POLL_SECONDS while the sheet is live or paused, IDLE_POLL_SECONDS otherwise. */
export function pollIntervalMs(s: Pick<RunOfShowLiveState, 'state'> | null): number {
  return (s && isRunning(s) ? LIVE_POLL_SECONDS : IDLE_POLL_SECONDS) * 1000;
}
