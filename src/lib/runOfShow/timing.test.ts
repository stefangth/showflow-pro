import { describe, expect, it } from 'vitest';
import {
  anchorForSession,
  computeTimeline,
  formatDuration,
  planDelta,
  totalSeconds,
  untimedCount,
  type TimedRowInput,
} from './timing';

const item = (id: string, durationSeconds: number | null): TimedRowInput => ({
  id,
  kind: 'item',
  durationSeconds,
});

describe('computeTimeline', () => {
  it('computes clocks from an HH:MM:SS anchor', () => {
    const rows = [item('a', 300), item('b', 600), item('c', 120)];
    const out = computeTimeline(rows, '19:30:00');
    expect(out.map((r) => r.startClock)).toEqual(['19:30', '19:35', '19:45']);
    expect(totalSeconds(rows)).toBe(1020);
  });

  it('gives sections and notes no time', () => {
    const rows: TimedRowInput[] = [
      item('a', 300),
      { id: 's', kind: 'section', durationSeconds: null },
      { id: 'n', kind: 'note', durationSeconds: 999 },
      item('b', 60),
    ];
    const out = computeTimeline(rows, '19:30');
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 300, 300, 300]);
    expect(out[3].startClock).toBe('19:35');
    expect(totalSeconds(rows)).toBe(360);
  });

  it('returns relative times when the anchor is null', () => {
    const out = computeTimeline([item('a', 300), item('b', 600), item('c', 60)], null);
    expect(out.map((r) => r.startClock)).toEqual([null, null, null]);
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 300, 900]);
  });

  it('treats an unparseable anchor like null', () => {
    const out = computeTimeline([item('a', 60), item('b', 60)], 'garbage');
    expect(out.map((r) => r.startClock)).toEqual([null, null]);
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 60]);
    expect(JSON.stringify(out)).not.toContain('NaN');
  });

  it('wraps past midnight', () => {
    const out = computeTimeline([item('a', 1200), item('b', 60)], '23:50');
    expect(out.map((r) => r.startClock)).toEqual(['23:50', '00:10']);
  });

  it('floors clocks to the minute', () => {
    const out = computeTimeline([item('a', 90), item('b', 60)], '19:30');
    expect(out.map((r) => r.startClock)).toEqual(['19:30', '19:31']);
  });

  it('keeps anchor seconds for offsets but floors the clock', () => {
    const out = computeTimeline([item('a', 30), item('b', 30)], '19:30:45');
    expect(out.map((r) => r.startClock)).toEqual(['19:30', '19:31']);
  });

  it('counts a null item duration as zero', () => {
    const rows = [item('a', null), item('b', 60)];
    const out = computeTimeline(rows, null);
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 0]);
    expect(totalSeconds(rows)).toBe(60);
  });
});

describe('leaving a row out of timing', () => {
  const left = (id: string, durationSeconds: number | null): TimedRowInput => ({
    id,
    kind: 'item',
    durationSeconds,
    timed: false,
  });

  it('keeps the clock of a left out row where it falls and does not push the rows after it', () => {
    const rows = [left('walk', 1800), item('open', 720), item('clown', 510)];
    const out = computeTimeline(rows, '19:30');
    expect(out.map((r) => r.startClock)).toEqual(['19:30', '19:30', '19:42']);
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 0, 720]);
  });

  it('gives a left out row in the middle the offset of the row before it ends', () => {
    const rows = [item('a', 300), left('b', 600), item('c', 60)];
    const out = computeTimeline(rows, null);
    expect(out.map((r) => r.offsetSeconds)).toEqual([0, 300, 300]);
  });

  it('excludes left out rows from the total and counts them', () => {
    const rows = [left('walk', 1800), item('open', 720), item('clown', 510)];
    expect(totalSeconds(rows)).toBe(1230);
    expect(untimedCount(rows)).toBe(1);
  });

  it('treats a missing flag as timed', () => {
    const rows = [item('a', 60), { ...item('b', 60), timed: true }];
    expect(totalSeconds(rows)).toBe(120);
    expect(untimedCount(rows)).toBe(0);
  });

  it('never counts sections or notes as not timed', () => {
    const rows: TimedRowInput[] = [
      { id: 's', kind: 'section', durationSeconds: null, timed: false },
      { id: 'n', kind: 'note', durationSeconds: null, timed: false },
      item('a', 60),
    ];
    expect(untimedCount(rows)).toBe(0);
    expect(totalSeconds(rows)).toBe(60);
  });
});

describe('planDelta', () => {
  it('reports on, over and null', () => {
    expect(planDelta(5400, 90)).toEqual({ deltaSeconds: 0, state: 'on' });
    expect(planDelta(5460, 90)).toEqual({ deltaSeconds: 60, state: 'over' });
    expect(planDelta(5340, 90)).toEqual({ deltaSeconds: -60, state: 'under' });
    expect(planDelta(100, null)).toBeNull();
  });
});

describe('formatDuration', () => {
  it('formats m:ss and h:mm:ss', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(45)).toBe('0:45');
    expect(formatDuration(3725)).toBe('1:02:05');
  });
  it('formats the absolute value of negatives', () => {
    expect(formatDuration(-65)).toBe('1:05');
  });
});

describe('anchorForSession', () => {
  const date = { session_1: '19:30:00', session_2: '21:00:00', session_3: null };
  it('picks the session time', () => {
    expect(anchorForSession(date, 2)).toBe('21:00:00');
    expect(anchorForSession(date, 3)).toBeNull();
  });
});
