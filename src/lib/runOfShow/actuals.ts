import { isCallable, type LiveRow } from './live.ts';
import { dateKeyIn, wallClockToInstant } from '../timeZones.ts';

export type RunLogEntry = {
  runId: string;
  rowId: string | null;
  title: string;
  plannedSeconds: number;
  startedAt: string;
  endedAt: string | null;
  pausedSeconds: number;
};

export type ActualRun = {
  runId: string;
  kind: 'show' | 'rehearsal';
  startedAt: string;
  endedAt: string;
  entries: RunLogEntry[];
};

export type DiffTone = 'confirmed' | 'waiting' | 'risk' | 'neutral';

export type ActualRow =
  | { kind: 'section'; key: string; title: string }
  | {
      kind: 'item';
      key: string;
      title: string;
      removed: boolean;
      played: boolean;
      /** Null for a removed row: it has no place in today's plan, so no planned start is shown. */
      plannedStartMs: number | null;
      actualStartMs: number | null;
      plannedSeconds: number;
      actualSeconds: number | null;
      diffSeconds: number | null;
      tone: DiffTone;
      earlyShare: number;
      lateShare: number;
    };

export type ActualSummary = {
  startedMs: number;
  plannedStartMs: number;
  startedTone: DiffTone;
  endedMs: number;
  plannedEndMs: number;
  endedTone: DiffTone;
  lengthSeconds: number;
  plannedLengthSeconds: number;
  longest: { title: string; seconds: number } | null;
};

/** Within this many seconds of the plan counts as on time (B1's ON_TIME_SECONDS). */
const ON_TIME_SECONDS = 10;
/** Up to this many seconds long is a small overrun. */
const SMALL_OVERRUN_SECONDS = 60;

const byStart = (a: RunLogEntry, b: RunLogEntry) => Date.parse(a.startedAt) - Date.parse(b.startedAt);

/**
 * Closed runs only (Decision 1), newest first. A run is the log rows sharing a run id; it is a
 * show when its first start falls on the show date in the zone, otherwise a rehearsal (Decision 2).
 */
export function groupRuns(entries: RunLogEntry[], ctx: { showDate: string; zone: string }): ActualRun[] {
  const byRun = new Map<string, RunLogEntry[]>();
  for (const e of entries) {
    const list = byRun.get(e.runId);
    if (list) list.push(e);
    else byRun.set(e.runId, [e]);
  }
  const runs: ActualRun[] = [];
  for (const [runId, list] of byRun) {
    if (list.some((e) => e.endedAt === null)) continue;
    const sorted = [...list].sort(byStart);
    const startedAt = sorted[0].startedAt;
    const endedAt = sorted.reduce(
      (latest, e) => (Date.parse(e.endedAt as string) > Date.parse(latest) ? (e.endedAt as string) : latest),
      sorted[0].endedAt as string,
    );
    const kind = dateKeyIn(ctx.zone, new Date(startedAt)) === ctx.showDate ? 'show' : 'rehearsal';
    runs.push({ runId, kind, startedAt, endedAt, entries: sorted });
  }
  return runs.sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

/** Decision 3: stored start for the latest run, nearest session for an older show, own start for a rehearsal. */
export function runPlannedStartMs(
  run: ActualRun,
  ctx: {
    latest: { runId: string | null; plannedStartAt: string | null };
    showDate: string;
    zone: string;
    sessions: (string | null)[];
  },
): number {
  if (ctx.latest.runId === run.runId && ctx.latest.plannedStartAt) {
    return Date.parse(ctx.latest.plannedStartAt);
  }
  const first = Date.parse(run.startedAt);
  if (run.kind === 'rehearsal') return first;
  let best: number | null = null;
  for (const session of ctx.sessions) {
    if (!session) continue;
    const ms = wallClockToInstant(ctx.showDate, session, ctx.zone).getTime();
    if (Number.isNaN(ms)) continue;
    if (best === null || Math.abs(ms - first) < Math.abs(best - first)) best = ms;
  }
  return best ?? first;
}

export function diffTone(diffSeconds: number | null): DiffTone {
  if (diffSeconds === null || diffSeconds === 0) return 'neutral';
  if (diffSeconds < 0) return 'confirmed';
  return diffSeconds <= SMALL_OVERRUN_SECONDS ? 'waiting' : 'risk';
}

/** Absolute value as m:ss (h:mm:ss from an hour), without a sign. Zero has no text. */
export function formatDiff(diffSeconds: number): { sign: 'late' | 'early' | 'on'; text: string } {
  if (diffSeconds === 0) return { sign: 'on', text: '' };
  const total = Math.abs(Math.floor(diffSeconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  const text = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  return { sign: diffSeconds > 0 ? 'late' : 'early', text };
}

/** Same math as live.ts actualSeconds (every play, minus paused time), over entries already chosen. */
function playedSeconds(entries: RunLogEntry[]): number {
  return entries.reduce((sum, e) => {
    const seconds = Math.floor((Date.parse(e.endedAt as string) - Date.parse(e.startedAt)) / 1000) - e.pausedSeconds;
    return sum + Math.max(0, seconds);
  }, 0);
}

function clockTone(diffSeconds: number): DiffTone {
  if (diffSeconds > ON_TIME_SECONDS) return 'waiting';
  if (diffSeconds < -ON_TIME_SECONDS) return 'confirmed';
  return 'neutral';
}

type ItemRow = Extract<ActualRow, { kind: 'item' }>;

export function buildActuals(input: {
  run: ActualRun;
  sheetRows: LiveRow[];
  plannedStartMs: number;
  plannedMinutes: number | null;
}): { rows: ActualRow[]; summary: ActualSummary } {
  const { run, sheetRows, plannedStartMs, plannedMinutes } = input;
  const byRow = new Map<string, RunLogEntry[]>();
  for (const e of run.entries) {
    if (e.rowId === null) continue;
    const list = byRow.get(e.rowId);
    if (list) list.push(e);
    else byRow.set(e.rowId, [e]);
  }

  let cursorMs = plannedStartMs;
  const rows: ActualRow[] = [];
  const items: ItemRow[] = [];

  const makeItem = (key: string, title: string, removed: boolean, entries: RunLogEntry[], fallbackPlanned: number): ItemRow => {
    const played = entries.length > 0;
    const planned = played ? entries[0].plannedSeconds : fallbackPlanned;
    const actual = played ? playedSeconds(entries) : null;
    const item: ItemRow = {
      kind: 'item',
      key,
      title,
      removed,
      played,
      plannedStartMs: removed ? null : cursorMs,
      actualStartMs: played ? Date.parse(entries[0].startedAt) : null,
      plannedSeconds: planned,
      actualSeconds: actual,
      diffSeconds: actual === null ? null : actual - planned,
      tone: 'neutral',
      earlyShare: 0,
      lateShare: 0,
    };
    item.tone = diffTone(item.diffSeconds);
    cursorMs += planned * 1000;
    items.push(item);
    return item;
  };

  for (const r of sheetRows) {
    if (r.kind === 'section') rows.push({ kind: 'section', key: r.id, title: r.title });
    else if (isCallable(r)) {
      rows.push(makeItem(r.id, r.title, false, byRow.get(r.id) ?? [], r.durationSeconds ?? 0));
      byRow.delete(r.id);
    }
  }

  // Plays whose row is gone or no longer callable (deleted, untimed, a section or a note):
  // one line per row id, each deleted play on its own, in start order under the title snapshot.
  const removed: RunLogEntry[][] = [...byRow.values(), ...run.entries.filter((e) => e.rowId === null).map((e) => [e])];
  removed.sort((a, b) => byStart(a[0], b[0]));
  removed.forEach((entries, i) => {
    rows.push(makeItem(`removed-${i}`, entries[0].title, true, entries, entries[0].plannedSeconds));
  });

  const maxAbs = items.reduce((m, it) => Math.max(m, it.diffSeconds === null ? 0 : Math.abs(it.diffSeconds)), 0);
  if (maxAbs > 0) {
    for (const it of items) {
      if (it.diffSeconds === null) continue;
      const share = Math.abs(it.diffSeconds) / (1.5 * maxAbs);
      if (it.diffSeconds > 0) it.lateShare = share;
      else if (it.diffSeconds < 0) it.earlyShare = share;
    }
  }

  const startedMs = Date.parse(run.startedAt);
  const endedMs = Date.parse(run.endedAt);
  // An unset plan length follows the table's own planned seconds, not today's sheet.
  const plannedLengthSeconds = plannedMinutes !== null ? plannedMinutes * 60 : Math.round((cursorMs - plannedStartMs) / 1000);
  const plannedEnd = plannedStartMs + plannedLengthSeconds * 1000;

  let longest: ActualSummary['longest'] = null;
  for (const it of items) {
    if (it.diffSeconds !== null && it.diffSeconds > 0 && (longest === null || it.diffSeconds > longest.seconds)) {
      longest = { title: it.title, seconds: it.diffSeconds };
    }
  }

  return {
    rows,
    summary: {
      startedMs,
      plannedStartMs,
      startedTone: clockTone(Math.round((startedMs - plannedStartMs) / 1000)),
      endedMs,
      plannedEndMs: plannedEnd,
      endedTone: clockTone(Math.round((endedMs - plannedEnd) / 1000)),
      lengthSeconds: Math.floor((endedMs - startedMs) / 1000),
      plannedLengthSeconds,
      longest,
    },
  };
}
