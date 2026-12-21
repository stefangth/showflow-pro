import { describe, expect, it } from 'vitest';
import {
  actualSeconds,
  derivedPlayedIds,
  elapsedSeconds,
  followState,
  followStatuses,
  followWindow,
  pollIntervalMs,
  projectedStartMs,
  isAbandoned,
  isCallable,
  isUnscheduledRun,
  livePlannedEndMs,
  itemRemainingSeconds,
  neighbourRowId,
  normaliseAbandoned,
  planStrip,
  plannedEndMs,
  projectedEndMs,
  rowLiveStatuses,
  running,
  type LiveLogEntry,
  type LiveRow,
  type RunOfShowLiveState,
} from './live';

const at = (hhmmss: string) => Date.parse(`2026-12-16T${hhmmss}Z`);
const iso = (hhmmss: string) => `2026-12-16T${hhmmss}Z`;

function item(id: string, durationSeconds: number | null = 60, timed = true): LiveRow {
  return { id, kind: 'item', timed, durationSeconds, title: id };
}
const section = (id: string): LiveRow => ({
  id,
  kind: 'section',
  timed: true,
  durationSeconds: null,
  title: id,
});
const note = (id: string): LiveRow => ({
  id,
  kind: 'note',
  timed: true,
  durationSeconds: null,
  title: id,
});

function liveState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: 'sheet',
    state: 'live',
    currentRowId: 'a',
    currentStartedAt: iso('20:01:00'),
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: iso('19:30:00'),
    plannedStartAt: iso('19:30:00'),
    endedAt: null,
    callerUserId: 'u1',
    stepSeq: 1,
    keepTimes: true,
    runId: 'run',
    session: 1,
    updatedAt: iso('20:01:00'),
    lastActivityAt: iso('20:01:00'),
    callerName: null,
    ...over,
  };
}

const none: ReadonlySet<string> = new Set();

describe('isCallable', () => {
  it('is true only for a timed item', () => {
    expect(isCallable(item('a'))).toBe(true);
    expect(isCallable(section('s'))).toBe(false);
    expect(isCallable(note('n'))).toBe(false);
    expect(isCallable(item('u', 60, false))).toBe(false);
  });
});

describe('neighbourRowId', () => {
  const rows = [item('a'), note('n'), section('s'), item('u', 60, false), item('b')];

  it('next skips sections, notes and untimed items', () => {
    expect(neighbourRowId(rows, 'a', 'next', none)).toBe('b');
  });
  it('back skips the same rows', () => {
    expect(neighbourRowId(rows, 'b', 'back', none)).toBe('a');
  });
  it('next of the last callable row is null', () => {
    expect(neighbourRowId(rows, 'b', 'next', none)).toBeNull();
  });
  it('back of the first callable row is null', () => {
    expect(neighbourRowId(rows, 'a', 'back', none)).toBeNull();
  });
  it('with no current row, next is the first callable row not yet played', () => {
    expect(neighbourRowId(rows, null, 'next', new Set(['a']))).toBe('b');
    expect(neighbourRowId(rows, null, 'next', none)).toBe('a');
  });
  it('with no current row, back is the last callable row that was played', () => {
    expect(neighbourRowId(rows, null, 'back', new Set(['a', 'b']))).toBe('b');
    expect(neighbourRowId(rows, null, 'back', new Set(['a']))).toBe('a');
    expect(neighbourRowId(rows, null, 'back', none)).toBeNull();
  });
  it('treats a current row no longer on the sheet like no current row', () => {
    expect(neighbourRowId(rows, 'gone', 'next', new Set(['a']))).toBe('b');
  });
});

describe('elapsedSeconds', () => {
  it('counts from the row start', () => {
    expect(elapsedSeconds(liveState(), at('20:03:16'))).toBe(136);
  });
  it('freezes at paused_at', () => {
    const s = liveState({ state: 'paused', pausedAt: iso('20:02:00') });
    expect(elapsedSeconds(s, at('20:05:00'))).toBe(60);
  });
  it('subtracts earlier paused time', () => {
    expect(elapsedSeconds(liveState({ pausedSeconds: 30 }), at('20:03:16'))).toBe(106);
  });
  it('is 0 when idle or ended', () => {
    expect(elapsedSeconds(liveState({ state: 'idle' }), at('20:03:16'))).toBe(0);
    expect(elapsedSeconds(liveState({ state: 'ended' }), at('20:03:16'))).toBe(0);
  });
  it('is 0 when no row has started', () => {
    expect(elapsedSeconds(liveState({ currentStartedAt: null }), at('20:03:16'))).toBe(0);
  });
  it('never goes negative under clock skew', () => {
    expect(elapsedSeconds(liveState(), at('20:00:50'))).toBe(0);
  });
});

describe('itemRemainingSeconds', () => {
  const rows = [item('a', 270), item('b', 120)];
  it('is planned minus elapsed', () => {
    expect(itemRemainingSeconds(liveState(), rows, at('20:03:16'))).toBe(134);
  });
  it('goes negative when over time', () => {
    expect(itemRemainingSeconds(liveState(), rows, at('20:07:00'))).toBe(-90);
  });
  it('is null with no current row', () => {
    expect(itemRemainingSeconds(liveState({ currentRowId: null }), rows, at('20:03:16'))).toBeNull();
    expect(itemRemainingSeconds(liveState({ currentRowId: 'gone' }), rows, at('20:03:16'))).toBeNull();
  });
});

describe('plannedEndMs', () => {
  const rows = [item('a', 3600), note('n'), item('b', 1800), item('u', 999, false)];
  it('is start plus the planned length', () => {
    expect(plannedEndMs(at('19:30:00'), 135, rows)).toBe(at('21:45:00'));
  });
  it('falls back to start plus the timed total', () => {
    expect(plannedEndMs(at('19:30:00'), null, rows)).toBe(at('20:30:00') + 1800 * 1000);
  });
  it('is null without a start', () => {
    expect(plannedEndMs(null, 135, rows)).toBeNull();
  });
});

describe('livePlannedEndMs', () => {
  const rows = [item('a', 3600), note('n'), item('b', 1800)];
  it('reads the planned length on a scheduled run', () => {
    const s = liveState({ plannedStartAt: iso('19:30:00'), showStartedAt: iso('19:31:05.123456') });
    expect(isUnscheduledRun(s)).toBe(false);
    expect(livePlannedEndMs(s, 135, rows)).toBe(at('21:45:00'));
  });
  it('paces a run with no slot of its own (a rehearsal) by the row lengths', () => {
    // The server stamps planned_start_at = now() when the day has no slot: both match.
    const s = liveState({ plannedStartAt: iso('15:02:10.5'), showStartedAt: iso('15:02:10.5') });
    expect(isUnscheduledRun(s)).toBe(true);
    expect(livePlannedEndMs(s, 135, rows)).toBe(at('15:02:10.5') + 5400 * 1000);
  });
  it('is null before a run starts', () => {
    const s = liveState({ state: 'idle', plannedStartAt: null, showStartedAt: null });
    expect(isUnscheduledRun(s)).toBe(false);
    expect(livePlannedEndMs(s, 135, rows)).toBeNull();
  });
});

describe('projectedEndMs', () => {
  const rows = [item('a', 270), section('s'), item('u', 500, false), item('b', 120), item('c', 60)];
  it('is now plus the remaining time plus the later callable rows', () => {
    const now = at('20:03:16');
    expect(projectedEndMs(liveState(), rows, now)).toBe(now + 134_000 + 180_000);
  });
  it('counts an overrun row as zero remaining', () => {
    const now = at('20:07:00');
    expect(projectedEndMs(liveState(), rows, now)).toBe(now + 180_000);
  });
  it('holds still within a second when the row started off the whole second', () => {
    const s = liveState({ currentStartedAt: '2026-12-16T20:01:00.600Z' });
    const ends = [100, 400, 599, 600, 900].map((ms) =>
      projectedEndMs(s, rows, Date.parse(`2026-12-16T20:03:16.${String(ms).padStart(3, '0')}Z`)),
    );
    expect(new Set(ends).size).toBe(1);
    expect(ends[0]).toBe(Date.parse('2026-12-16T20:01:00.600Z') + (270 + 180) * 1000);
  });
  it('advances with now while paused', () => {
    const s = liveState({ state: 'paused', pausedAt: iso('20:02:00') });
    const first = projectedEndMs(s, rows, at('20:03:00'));
    const later = projectedEndMs(s, rows, at('20:04:00'));
    expect((later ?? 0) - (first ?? 0)).toBe(60_000);
  });
  it('moves one second per second while paused off the whole second', () => {
    const s = liveState({
      state: 'paused',
      currentStartedAt: '2026-12-16T20:01:00.600Z',
      pausedAt: '2026-12-16T20:02:00.300Z',
    });
    const t = (iso: string) => projectedEndMs(s, rows, Date.parse(iso)) ?? 0;
    expect(t('2026-12-16T20:03:00.100Z')).toBe(t('2026-12-16T20:03:00.500Z'));
    expect(t('2026-12-16T20:03:01.700Z') - t('2026-12-16T20:03:00.700Z')).toBe(1000);
  });
  it('is null when nothing is live or no row is current', () => {
    expect(projectedEndMs(liveState({ state: 'idle' }), rows, at('20:03:16'))).toBeNull();
    expect(projectedEndMs(liveState({ currentRowId: null }), rows, at('20:03:16'))).toBeNull();
  });
});

describe('running', () => {
  it('is on within 10 seconds either way', () => {
    expect(running(at('21:45:10'), at('21:45:00'))).toEqual({ state: 'on', seconds: 10 });
    expect(running(at('21:44:50'), at('21:45:00'))).toEqual({ state: 'on', seconds: 10 });
  });
  it('is behind when projected later', () => {
    expect(running(at('21:46:20'), at('21:45:00'))).toEqual({ state: 'behind', seconds: 80 });
  });
  it('is ahead when projected earlier', () => {
    expect(running(at('21:43:40'), at('21:45:00'))).toEqual({ state: 'ahead', seconds: 80 });
  });
  it('is null when either end is unknown', () => {
    expect(running(null, at('21:45:00'))).toBeNull();
    expect(running(at('21:45:00'), null)).toBeNull();
  });
});

describe('rowLiveStatuses', () => {
  const rows = [item('a'), section('s'), item('b'), note('n'), item('u', 60, false), item('c'), item('d')];

  it('marks done, current, next, upcoming and passive', () => {
    const map = rowLiveStatuses(rows, liveState({ currentRowId: 'b' }), new Set(['a', 'b']));
    expect(map.get('a')).toBe('done');
    expect(map.get('b')).toBe('current');
    expect(map.get('c')).toBe('next');
    expect(map.get('d')).toBe('upcoming');
    expect(map.get('s')).toBe('passive');
    expect(map.get('n')).toBe('passive');
    expect(map.get('u')).toBe('passive');
  });
  it('treats played rows after the current one as upcoming after a Back', () => {
    const map = rowLiveStatuses(rows, liveState({ currentRowId: 'a' }), new Set(['a', 'b']));
    expect(map.get('b')).toBe('next');
  });
  it('with no current row, played rows are done and the next unplayed row is next', () => {
    const map = rowLiveStatuses(rows, liveState({ currentRowId: null }), new Set(['a']));
    expect(map.get('a')).toBe('done');
    expect(map.get('b')).toBe('next');
    expect(map.get('c')).toBe('upcoming');
  });
  it('has no current or next when idle', () => {
    const map = rowLiveStatuses(rows, liveState({ state: 'idle', currentRowId: null }), none);
    expect(map.get('a')).toBe('upcoming');
    expect(map.get('s')).toBe('passive');
  });
});

describe('actualSeconds', () => {
  const log: LiveLogEntry[] = [
    { rowId: 'a', startedAt: iso('20:00:00'), endedAt: iso('20:02:00'), pausedSeconds: 0 },
    { rowId: 'b', startedAt: iso('20:02:00'), endedAt: iso('20:03:00'), pausedSeconds: 0 },
    { rowId: 'a', startedAt: iso('20:03:00'), endedAt: iso('20:04:00'), pausedSeconds: 10 },
    { rowId: 'a', startedAt: iso('20:05:00'), endedAt: null, pausedSeconds: 0 },
  ];
  it('sums every play of the row, open entry up to now, minus paused time', () => {
    expect(actualSeconds('a', log, at('20:05:30'))).toBe(120 + 50 + 30);
  });
  it('is null for a row never played', () => {
    expect(actualSeconds('zzz', log, at('20:05:30'))).toBeNull();
  });
});

describe('planStrip', () => {
  const timed = Array.from({ length: 24 }, (_, i) => item(`r${i}`, i < 23 ? 330 : 270));
  const rows = [section('s'), note('n'), item('u', 900, false), ...timed];

  it('computes start, length, end and counts', () => {
    const total = timed.reduce((sum, r) => sum + (r.durationSeconds ?? 0), 0);
    expect(total).toBe(7860);
    expect(planStrip({ anchor: '19:30', plannedMinutes: 135, rows })).toEqual({
      plannedStart: '19:30',
      plannedLengthSeconds: 8100,
      plannedEnd: '21:45',
      timedRows: 24,
      timedTotalSeconds: 7860,
    });
  });
  it('ends at start plus the timed total when there is no planned length', () => {
    const out = planStrip({ anchor: '19:30', plannedMinutes: null, rows });
    expect(out.plannedLengthSeconds).toBeNull();
    expect(out.plannedEnd).toBe('21:41');
  });
  it('has no start or end without an anchor', () => {
    const out = planStrip({ anchor: null, plannedMinutes: 135, rows });
    expect(out.plannedStart).toBeNull();
    expect(out.plannedEnd).toBeNull();
    expect(out.timedRows).toBe(24);
  });
  it('wraps past midnight', () => {
    expect(planStrip({ anchor: '23:30', plannedMinutes: 90, rows: [] }).plannedEnd).toBe('01:00');
  });
});

describe('isAbandoned', () => {
  const twelveHoursLater = at('20:01:00') + 12 * 3600 * 1000;

  it('is false for a live or paused run with activity under 12 hours old', () => {
    expect(isAbandoned(liveState(), twelveHoursLater - 1000)).toBe(false);
    expect(isAbandoned(liveState({ state: 'paused' }), twelveHoursLater - 1000)).toBe(false);
  });

  it('is true for a live or paused run whose last activity is 12 hours old or more', () => {
    // Same boundary as run_of_show_live_running: running only while last activity > now - 12h.
    expect(isAbandoned(liveState(), twelveHoursLater)).toBe(true);
    expect(isAbandoned(liveState({ state: 'paused' }), twelveHoursLater + 1000)).toBe(true);
  });

  it('is true for a live run with no recorded activity', () => {
    expect(isAbandoned(liveState({ lastActivityAt: null }), at('20:01:00'))).toBe(true);
  });

  it('is false for idle and ended runs, however old', () => {
    expect(isAbandoned(liveState({ state: 'idle' }), twelveHoursLater * 2)).toBe(false);
    expect(isAbandoned(liveState({ state: 'ended' }), twelveHoursLater * 2)).toBe(false);
  });
});

describe('normaliseAbandoned', () => {
  it('returns the state unchanged while it is not abandoned', () => {
    const s = liveState();
    expect(normaliseAbandoned(s, at('20:02:00'))).toBe(s);
  });

  it('reads an abandoned run as ended at its last activity, with no current row', () => {
    const s = liveState({ state: 'paused', pausedAt: iso('20:01:00') });
    const out = normaliseAbandoned(s, at('20:01:00') + 13 * 3600 * 1000);
    expect(out).toEqual({
      ...s,
      state: 'ended',
      currentRowId: null,
      currentStartedAt: null,
      pausedAt: null,
      endedAt: iso('20:01:00'),
    });
  });
});

describe('follow math', () => {
  const rows: LiveRow[] = [
    item('welcome', 120),
    section('act1'),
    item('opening', 510),
    item('mirror', 360),
    item('duet', 270),
    item('main', 2700),
    section('interval-head'),
    item('interval', 1200),
    item('finale', 260),
  ];
  const base: RunOfShowLiveState = {
    sheetId: 's1',
    state: 'live',
    currentRowId: 'duet',
    currentStartedAt: iso('20:00:00'),
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: iso('19:30:00'),
    plannedStartAt: iso('19:30:00'),
    endedAt: null,
    callerUserId: null,
    stepSeq: 3,
    keepTimes: true,
    runId: 'r1',
    session: 1,
    updatedAt: iso('20:00:00'),
    lastActivityAt: iso('20:00:00'),
    callerName: null,
  };
  const HOUR = 3600 * 1000;

  describe('followState', () => {
    it('shows an abandoned run as ended at its last activity, not idle', () => {
      const now = at('20:00:00') + 13 * HOUR;
      const out = followState(base, now);
      expect(out.state).toBe('ended');
      expect(out.endedAt).toBe(base.lastActivityAt);
      expect(out.currentRowId).toBeNull();
    });
    it('keeps an abandoned run ended even long after 12 hours (only an explicit end goes idle)', () => {
      const out = followState(base, at('20:00:00') + 40 * HOUR);
      expect(out.state).toBe('ended');
    });
    it('reads an explicitly ended run idle once the end is more than 12 hours old', () => {
      const ended: RunOfShowLiveState = { ...base, state: 'ended', currentRowId: null, endedAt: iso('22:00:00') };
      expect(followState(ended, at('22:00:00') + 12 * HOUR + 1000).state).toBe('idle');
    });
    it('keeps an explicitly ended run ended at 11 hours and at exactly 12 hours', () => {
      const ended: RunOfShowLiveState = { ...base, state: 'ended', currentRowId: null, endedAt: iso('22:00:00') };
      expect(followState(ended, at('22:00:00') + 11 * HOUR).state).toBe('ended');
      expect(followState(ended, at('22:00:00') + 12 * HOUR).state).toBe('ended');
    });
    it('returns a fresh live run and an idle run unchanged', () => {
      expect(followState(base, at('20:05:00'))).toBe(base);
      const idle: RunOfShowLiveState = { ...base, state: 'idle', currentRowId: null };
      expect(followState(idle, at('20:05:00'))).toBe(idle);
    });
  });

  describe('derivedPlayedIds and followStatuses', () => {
    it('derives done as the callable rows before the current one', () => {
      expect([...derivedPlayedIds(rows, 'duet')]).toEqual(['welcome', 'opening', 'mirror']);
    });
    it('derives nothing without a current row', () => {
      expect(derivedPlayedIds(rows, null).size).toBe(0);
      expect(derivedPlayedIds(rows, 'gone').size).toBe(0);
    });
    it('marks done, current, next, upcoming and passive', () => {
      const m = followStatuses(rows, base);
      expect(m.get('welcome')).toBe('done');
      expect(m.get('mirror')).toBe('done');
      expect(m.get('duet')).toBe('current');
      expect(m.get('main')).toBe('next');
      expect(m.get('interval')).toBe('upcoming');
      expect(m.get('act1')).toBe('passive');
    });
    it('has no done and no current without a current row', () => {
      const m = followStatuses(rows, { ...base, currentRowId: null });
      expect([...m.values()]).not.toContain('done');
      expect([...m.values()]).not.toContain('current');
    });
  });

  describe('projectedStartMs', () => {
    const now = at('20:03:16');
    const live: RunOfShowLiveState = { ...base, currentStartedAt: iso('20:01:00') }; // 136 s elapsed, 134 s left
    it('projects the next row at now plus the remaining time', () => {
      expect(projectedStartMs(live, rows, 'main', now)).toBe(at('20:05:30'));
    });
    it('adds the planned length of the rows in between', () => {
      expect(projectedStartMs(live, rows, 'interval', now)).toBe(at('20:50:30'));
      expect(projectedStartMs(live, rows, 'finale', now)).toBe(now + (134 + 2700 + 1200) * 1000);
    });
    it('holds still within a second when the row started off the whole second', () => {
      const off: RunOfShowLiveState = { ...base, currentStartedAt: '2026-12-16T20:01:00.600Z' };
      const a = projectedStartMs(off, rows, 'main', Date.parse('2026-12-16T20:03:16.100Z'));
      const b = projectedStartMs(off, rows, 'main', Date.parse('2026-12-16T20:03:16.900Z'));
      expect(a).toBe(b);
    });
    it('gives the current row its own start and null for rows before it', () => {
      expect(projectedStartMs(live, rows, 'duet', now)).toBe(at('20:01:00'));
      expect(projectedStartMs(live, rows, 'mirror', now)).toBeNull();
      expect(projectedStartMs(live, rows, 'unknown', now)).toBeNull();
    });
    it('counts an overrun row as zero left', () => {
      expect(projectedStartMs(live, rows, 'main', at('20:10:00'))).toBe(at('20:10:00'));
    });
    it('freezes the remaining part while paused', () => {
      const paused: RunOfShowLiveState = { ...live, state: 'paused', pausedAt: iso('20:03:16') };
      const later = at('20:20:00');
      expect(projectedStartMs(paused, rows, 'main', later)).toBe(later + 134 * 1000);
    });
    it('is null when not running or with no current row', () => {
      expect(projectedStartMs({ ...live, state: 'idle' }, rows, 'main', now)).toBeNull();
      expect(projectedStartMs({ ...live, currentRowId: null }, rows, 'main', now)).toBeNull();
    });
  });

  describe('followWindow', () => {
    it('shows the last done row, the current row and the next two callable rows', () => {
      expect(followWindow(rows, 'duet')).toEqual(['mirror', 'duet', 'main', 'interval']);
    });
    it('starts at the current row when it is first', () => {
      expect(followWindow(rows, 'welcome')).toEqual(['welcome', 'opening', 'mirror']);
    });
    it('ends early near the end', () => {
      expect(followWindow(rows, 'finale')).toEqual(['interval', 'finale']);
    });
    it('shows the first three callable rows with no current row', () => {
      expect(followWindow(rows, null)).toEqual(['welcome', 'opening', 'mirror']);
      expect(followWindow(rows, 'gone')).toEqual(['welcome', 'opening', 'mirror']);
    });
  });

  describe('pollIntervalMs', () => {
    it('polls every 5 s while live or paused and every 30 s otherwise', () => {
      expect(pollIntervalMs({ state: 'live' })).toBe(5000);
      expect(pollIntervalMs({ state: 'paused' })).toBe(5000);
      expect(pollIntervalMs({ state: 'idle' })).toBe(30000);
      expect(pollIntervalMs({ state: 'ended' })).toBe(30000);
      expect(pollIntervalMs(null)).toBe(30000);
    });
  });
});
