import { describe, expect, it } from 'vitest';
import type { LiveRow, RunOfShowLiveState } from './live';
import { formatTimerClock, idlePlannedStartMs, nextSessionStartMs, timerFace, timerRowsToLiveRows } from './timer';

const at = (hhmmss: string) => Date.parse(`2026-12-16T${hhmmss}Z`);
const iso = (hhmmss: string) => `2026-12-16T${hhmmss}Z`;

const item = (id: string, title: string, durationSeconds: number): LiveRow => ({
  id,
  kind: 'item',
  timed: true,
  durationSeconds,
  title,
});
const rows: LiveRow[] = [
  item('a', 'Opening number', 510),
  { id: 's', kind: 'section', timed: true, durationSeconds: null, title: 'ACT ONE' },
  item('b', 'Aerial duet', 270),
  item('c', 'Act one main block', 2700),
];

const live: RunOfShowLiveState = {
  sheetId: 's1',
  state: 'live',
  currentRowId: 'b',
  currentStartedAt: iso('20:01:00'),
  pausedAt: null,
  pausedSeconds: 0,
  showStartedAt: iso('19:30:04.5'),
  plannedStartAt: iso('19:30:00'),
  endedAt: null,
  callerUserId: null,
  stepSeq: 2,
  keepTimes: true,
  runId: 'r1',
  session: 1,
  updatedAt: iso('20:01:00'),
  lastActivityAt: iso('20:01:00'),
  callerName: null,
};
const idle: RunOfShowLiveState = { ...live, state: 'idle', currentRowId: null, currentStartedAt: null, plannedStartAt: null, lastActivityAt: null };

const face = (over: Partial<Parameters<typeof timerFace>[0]> = {}) =>
  timerFace({ state: live, rows, titleShown: true, plannedStartMs: null, plannedMinutes: null, nowMs: at('20:03:16'), ...over });

describe('timerFace', () => {
  it('counts down a running row', () => {
    const f = face();
    expect(f).toMatchObject({ phase: 'running', title: 'Aerial duet', clockSeconds: 134, nextTitle: 'Act one main block' });
    expect(f.progress).toBeCloseTo(136 / 270, 3);
    expect(formatTimerClock(f)).toBe('2:14');
  });

  it('turns to last minute at 60 s left and not before', () => {
    expect(face({ nowMs: at('20:04:48') }).phase).toBe('lastMinute'); // 42 s left
    expect(formatTimerClock(face({ nowMs: at('20:04:48') }))).toBe('0:42');
    expect(face({ nowMs: at('20:04:00') }).phase).toBe('running'); // 90 s left
  });

  it('is last minute at exactly 60 s left and running at exactly 0 s left (Decision 17)', () => {
    // Aerial duet started 20:01:00 and plans 4:30, so it ends at 20:05:30.
    const sixty = face({ nowMs: at('20:04:30') });
    expect(sixty).toMatchObject({ phase: 'lastMinute', clockSeconds: 60 });
    expect(formatTimerClock(sixty)).toBe('1:00');
    expect(face({ nowMs: at('20:04:29') }).phase).toBe('running'); // 61 s left
    const zero = face({ nowMs: at('20:05:30') });
    expect(zero).toMatchObject({ phase: 'running', clockSeconds: 0 });
    expect(formatTimerClock(zero)).toBe('0:00');
    expect(face({ nowMs: at('20:05:31') }).phase).toBe('over');
  });

  it('formats a paused row that is over time as +m:ss', () => {
    const paused: RunOfShowLiveState = { ...live, state: 'paused', pausedAt: iso('20:06:35') };
    const f = face({ state: paused, nowMs: at('20:20:00') });
    expect(f).toMatchObject({ phase: 'paused', clockSeconds: -65 });
    expect(formatTimerClock(f)).toBe('+1:05');
  });

  it('formats an hour or more as h:mm:ss', () => {
    const long = rows.map((r) => (r.id === 'b' ? { ...r, durationSeconds: 3725 } : r));
    const f = face({ rows: long, nowMs: at('20:01:00') });
    expect(f.clockSeconds).toBe(3725);
    expect(formatTimerClock(f)).toBe('1:02:05');
    const over = face({ rows: long, nowMs: at('20:01:00') + (3725 + 3601) * 1000 });
    expect(formatTimerClock(over)).toBe('+1:00:01');
  });

  it('counts up when over time', () => {
    const f = face({ nowMs: at('20:06:35') }); // 5:35 elapsed
    expect(f).toMatchObject({ phase: 'over', clockSeconds: 65 });
    expect(formatTimerClock(f)).toBe('+1:05');
  });

  it('freezes while paused', () => {
    const paused: RunOfShowLiveState = { ...live, state: 'paused', pausedAt: iso('20:03:16') };
    const f = face({ state: paused, nowMs: at('20:30:00') });
    expect(f).toMatchObject({ phase: 'paused', clockSeconds: 134 });
    expect(formatTimerClock(f)).toBe('2:14');
  });

  it('shows the time to the planned start before the show on the day', () => {
    const f = timerFace({
      state: idle,
      rows,
      titleShown: true,
      plannedStartMs: at('19:30:00'),
      plannedMinutes: null,
      nowMs: at('19:30:00') - 760 * 1000,
    });
    expect(f).toMatchObject({ phase: 'before', title: 'Opening number', clockSeconds: 760, startsAtMs: at('19:30:00') });
    expect(formatTimerClock(f)).toBe('12:40');
  });

  it('is idle without a usable planned start', () => {
    for (const plannedStartMs of [null, at('19:00:00')]) {
      const f = timerFace({ state: idle, rows, titleShown: true, plannedStartMs, plannedMinutes: null, nowMs: at('19:30:00') });
      expect(f).toMatchObject({ phase: 'idle', clockSeconds: null });
      expect(formatTimerClock(f)).toBeNull();
    }
    expect(timerFace({ state: null, rows, titleShown: true, plannedStartMs: null, plannedMinutes: null, nowMs: 0 }).phase).toBe('idle');
  });

  it('reports an ended show with its end', () => {
    const ended: RunOfShowLiveState = { ...live, state: 'ended', currentRowId: null, endedAt: iso('22:10:00') };
    const f = face({ state: ended, nowMs: at('22:15:00') });
    expect(f).toMatchObject({ phase: 'ended', endedAtMs: at('22:10:00'), clockSeconds: null, title: null });
  });

  it('reads an abandoned run as ended at its last activity', () => {
    const f = face({ nowMs: at('20:01:00') + 13 * 3600 * 1000 });
    expect(f).toMatchObject({ phase: 'ended', endedAtMs: at('20:01:00') });
  });

  it('hides every title when titles are hidden, in every phase', () => {
    const paused: RunOfShowLiveState = { ...live, state: 'paused', pausedAt: iso('20:03:16') };
    const ended: RunOfShowLiveState = { ...live, state: 'ended', currentRowId: null, endedAt: iso('22:10:00') };
    for (const state of [live, paused, ended, idle]) {
      const f = face({ state, titleShown: false, plannedStartMs: at('21:00:00') });
      expect(f.title).toBeNull();
      expect(f.nextTitle).toBeNull();
    }
  });

  it('copes with no current row while live', () => {
    const f = face({ state: { ...live, currentRowId: 'gone' } });
    expect(f).toMatchObject({ clockSeconds: null, title: null, progress: null });
  });

  it('reports pace against the planned end', () => {
    // planned end 19:30 + 90 min = 21:00; projected = 20:03:16 + 134 s + 2700 s = 20:50:30 -> ahead
    const f = face({ plannedMinutes: 90 });
    expect(f.pace?.state).toBe('ahead');
    // no planned length: 19:30 + 3480 s of timed rows = 20:28 -> behind
    expect(face().pace?.state).toBe('behind');
  });

  it('paces a run with no slot of its own by the row lengths, not the planned length', () => {
    // A rehearsal: the server stamps the planned start with the same now() as the start.
    const rehearsal = { ...live, showStartedAt: iso('19:30:00'), plannedStartAt: iso('19:30:00') };
    expect(face({ plannedMinutes: 90, state: rehearsal }).pace?.state).toBe('behind');
  });
});

describe('idlePlannedStartMs', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  it('is the session start on the show day in the date zone', () => {
    expect(idlePlannedStartMs({ dateKey: '2026-12-16', sessionTime: '19:30:00', zone: 'Europe/Berlin', nowMs: now })).toBe(
      at('18:30:00'),
    );
    expect(idlePlannedStartMs({ dateKey: '2026-12-16', sessionTime: '19:30', zone: 'America/New_York', nowMs: now })).toBe(
      at('00:30:00') + 24 * 3600 * 1000,
    );
  });
  it('is null on another day or without a session time', () => {
    expect(idlePlannedStartMs({ dateKey: '2026-12-17', sessionTime: '19:30:00', zone: 'Europe/Berlin', nowMs: now })).toBeNull();
    expect(idlePlannedStartMs({ dateKey: '2026-12-16', sessionTime: null, zone: 'Europe/Berlin', nowMs: now })).toBeNull();
  });
  it('uses the day in the date zone, not in UTC', () => {
    const late = Date.parse('2026-12-16T23:30:00Z'); // already the 17th in Berlin
    expect(idlePlannedStartMs({ dateKey: '2026-12-16', sessionTime: '19:30:00', zone: 'Europe/Berlin', nowMs: late })).toBeNull();
  });
});

describe('nextSessionStartMs', () => {
  const base = { dateKey: '2026-12-16', zone: 'Europe/Berlin' };
  it('is the first set session start still ahead on the show day', () => {
    const sessionTimes = ['14:00:00', null, '19:30:00'];
    expect(nextSessionStartMs({ ...base, sessionTimes, nowMs: at('12:00:00') })).toBe(at('13:00:00'));
    // Session 1 has passed: the countdown targets the evening session.
    expect(nextSessionStartMs({ ...base, sessionTimes, nowMs: at('15:00:00') })).toBe(at('18:30:00'));
  });
  it('is null once every session has started, on another day, or with no session time', () => {
    expect(nextSessionStartMs({ ...base, sessionTimes: ['14:00:00', '19:30:00'], nowMs: at('19:00:00') })).toBeNull();
    expect(nextSessionStartMs({ ...base, dateKey: '2026-12-17', sessionTimes: ['19:30:00'], nowMs: at('12:00:00') })).toBeNull();
    expect(nextSessionStartMs({ ...base, sessionTimes: [null, null], nowMs: at('12:00:00') })).toBeNull();
  });
});

describe('timerRowsToLiveRows', () => {
  it('ids rows by position and makes them timed items', () => {
    const out = timerRowsToLiveRows([
      { position: 3, title: 'One', durationSeconds: 60 },
      { position: 5, title: '', durationSeconds: 0 },
    ]);
    expect(out).toEqual([
      { id: 'p3', kind: 'item', timed: true, durationSeconds: 60, title: 'One' },
      { id: 'p5', kind: 'item', timed: true, durationSeconds: 0, title: '' },
    ]);
  });
});
