import { describe, it, expect } from 'vitest';
import type { RunOfShowPublicSnapshot } from '@/data/runOfShow';
import {
  defaultShareExpiryDay,
  PUBLIC_LIVE_POLL_SECONDS,
  PUBLIC_POLL_SECONDS,
  PUBLIC_REVOKE_LAG_SECONDS,
  publicAnchor,
  publicDisplayColumns,
  publicViewRows,
  shareExpiryRange,
} from './publicView';

const snapshot: RunOfShowPublicSnapshot = {
  show: { program: 'Gala', subProgram: null },
  date: '2026-12-20',
  venue: 'Hall',
  sessions: [
    { number: 1, start: '14:00:00' },
    { number: 3, start: '19:30:00' },
  ],
  columns: [{ key: 'notes', kind: 'cell', label: 'Notes', width: 200 }],
  rows: [
    { position: 1, kind: 'section', title: 'Act one', durationSeconds: null, cells: {}, timed: true },
    { position: 2, kind: 'item', title: 'Opening', durationSeconds: 600, cells: { notes: 'Lights <b>down</b>' }, timed: true },
    { position: 3, kind: 'item', title: 'Song', durationSeconds: 90, cells: { notes: '' }, timed: true },
    { position: 4, kind: 'note', title: 'Hold', durationSeconds: null, cells: {}, timed: true },
  ],
  updatedAt: '2026-12-15T10:00:00Z',
  orgKind: 'production',
  allowGerman: false,
};

const LABELS = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

describe('publicDisplayColumns', () => {
  it('reads an empty v3 column list as empty, not as a legacy answer', () => {
    expect(publicDisplayColumns({ columns: [] }, LABELS)).toEqual([]);
  });

  it('maps v3 columns in order, a null label to the localized default', () => {
    const cols = publicDisplayColumns(
      {
        columns: [
          { key: 'notes', kind: 'cell', label: 'Notes', width: 200 },
          { key: 'title', kind: 'title', label: 'Act', width: 320 },
          { key: 'time', kind: 'time', label: null, width: 80 },
        ],
      },
      LABELS,
    );
    expect(cols.map((c) => [c.key, c.kind, c.label, c.width])).toEqual([
      ['notes', 'cell', 'Notes', 200],
      ['title', 'title', 'Act', 320],
      ['time', 'time', 'Time', 80],
    ]);
    expect(cols.every((c) => c.visible)).toBe(true);
  });

  it('reads a cached v2 answer: no kind means cell, behind the default Time, Length and Title', () => {
    const v2 = { columns: [{ key: 'notes', label: 'Notes', width: 200 }] } as unknown as Pick<
      RunOfShowPublicSnapshot,
      'columns'
    >;
    expect(publicDisplayColumns(v2, LABELS).map((c) => [c.key, c.kind, c.label])).toEqual([
      ['time', 'time', 'Time'],
      ['duration', 'duration', 'Length'],
      ['title', 'title', 'Title'],
      ['notes', 'cell', 'Notes'],
    ]);
  });

  it('never renders an artists column and clamps widths', () => {
    const odd = {
      columns: [
        { key: 'artists', kind: 'artists', label: null, width: 192 },
        { key: 'notes', kind: 'cell', label: 'Notes', width: 9999 },
      ],
    } as unknown as Pick<RunOfShowPublicSnapshot, 'columns'>;
    expect(publicDisplayColumns(odd, LABELS).map((c) => [c.key, c.width])).toEqual([['notes', 480]]);
  });
});

describe('publicAnchor', () => {
  it('returns the start of a set session and null otherwise', () => {
    expect(publicAnchor(snapshot, 3)).toBe('19:30:00');
    expect(publicAnchor(snapshot, 2)).toBeNull();
  });
});

describe('publicViewRows', () => {
  it('computes clock times from the chosen session', () => {
    const rows = publicViewRows(snapshot, publicAnchor(snapshot, 3));
    expect(rows.map((r) => r.startClock)).toEqual(['19:30', '19:30', '19:40', '19:41']);
    expect(rows.map((r) => r.offsetSeconds)).toEqual([0, 0, 600, 690]);
  });

  it('gives relative times only without an anchor', () => {
    const rows = publicViewRows(snapshot, null);
    expect(rows.every((r) => r.startClock === null)).toBe(true);
    expect(rows[2].offsetSeconds).toBe(600);
  });

  it('keys rows by position, keeps cells and has no artists', () => {
    const rows = publicViewRows(snapshot, null);
    expect(rows.map((r) => r.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(rows[1].cells).toEqual({ notes: 'Lights <b>down</b>' });
    expect(rows[1].title).toBe('Opening');
    expect(rows[1].durationSeconds).toBe(600);
    expect(rows.every((r) => r.artists.length === 0)).toBe(true);
  });
});

describe('publicViewRows timing', () => {
  it('carries timed and does not let a left out row push the next one', () => {
    const left: RunOfShowPublicSnapshot = {
      ...snapshot,
      rows: snapshot.rows.map((r) => (r.position === 2 ? { ...r, timed: false } : r)),
    };
    const rows = publicViewRows(left, publicAnchor(left, 3));
    expect(rows.map((r) => r.timed)).toEqual([true, false, true, true]);
    expect(rows.map((r) => r.startClock)).toEqual(['19:30', '19:30', '19:30', '19:31']);
  });

  it('reads a snapshot without the flag as timed', () => {
    const old = {
      ...snapshot,
      rows: snapshot.rows.map(({ timed: _timed, ...r }) => r),
    } as unknown as RunOfShowPublicSnapshot;
    expect(publicViewRows(old, null).every((r) => r.timed)).toBe(true);
  });
});

const B = 'Europe/Berlin';

describe('share expiry helpers', () => {
  // 2026-12-15 12:00 UTC is 13:00 in Berlin, the same calendar day.
  const now = new Date('2026-12-15T12:00:00Z');

  it('allows Berlin today to today + 90', () => {
    expect(shareExpiryRange(now, B)).toEqual({ min: '2026-12-15', max: '2027-03-15' });
  });

  it("counts today on the date's own zone", () => {
    // 23:30 UTC is the 16th in Berlin but still the 15th in London.
    expect(shareExpiryRange(new Date('2026-12-15T23:30:00Z'), 'Europe/London').min).toBe('2026-12-15');
    expect(defaultShareExpiryDay('2026-12-15', new Date('2026-12-15T23:30:00Z'), 'Europe/London', 'show_day')).toBe('2026-12-15');
  });

  it('uses the Berlin day, not the UTC day, near midnight', () => {
    // 23:30 UTC is already the 16th in Berlin.
    expect(shareExpiryRange(new Date('2026-12-15T23:30:00Z'), B).min).toBe('2026-12-16');
  });

  it('defaults to the day after the show date', () => {
    expect(defaultShareExpiryDay('2026-12-20', now, B)).toBe('2026-12-21');
  });

  it('defaults to tomorrow when the day after the show has passed', () => {
    expect(defaultShareExpiryDay('2026-12-01', now, B)).toBe('2026-12-16');
    expect(defaultShareExpiryDay('2026-12-14', now, B)).toBe('2026-12-16');
  });

  it('defaults to tomorrow when there is no show date', () => {
    expect(defaultShareExpiryDay(null, now, B)).toBe('2026-12-16');
  });

  it('caps the default at today + 90 for a show 120 days out', () => {
    expect(defaultShareExpiryDay('2027-04-14', now, B)).toBe('2027-03-15');
  });

  it('week_after defaults to a week after the show date', () => {
    expect(defaultShareExpiryDay('2026-12-20', now, B, 'week_after')).toBe('2026-12-27');
  });

  it('week_after falls back to tomorrow when that day is today or past', () => {
    expect(defaultShareExpiryDay('2026-12-08', now, B, 'week_after')).toBe('2026-12-16');
    expect(defaultShareExpiryDay('2026-12-01', now, B, 'week_after')).toBe('2026-12-16');
  });

  it('show_day defaults to the show date and keeps a show today', () => {
    expect(defaultShareExpiryDay('2026-12-20', now, B, 'show_day')).toBe('2026-12-20');
    expect(defaultShareExpiryDay('2026-12-15', now, B, 'show_day')).toBe('2026-12-15');
  });

  it('show_day falls back to tomorrow for a past show date', () => {
    expect(defaultShareExpiryDay('2026-12-14', now, B, 'show_day')).toBe('2026-12-16');
  });

  it('caps every option at today + 90', () => {
    expect(defaultShareExpiryDay('2027-04-14', now, B, 'week_after')).toBe('2027-03-15');
    expect(defaultShareExpiryDay('2027-04-14', now, B, 'show_day')).toBe('2027-03-15');
  });

  it('defaults to tomorrow without a show date for every option', () => {
    expect(defaultShareExpiryDay(null, now, B, 'show_day')).toBe('2026-12-16');
    expect(defaultShareExpiryDay(undefined, now, B, 'week_after')).toBe('2026-12-16');
  });

  it('states the revoke lag as poll plus cache', () => {
    expect(PUBLIC_REVOKE_LAG_SECONDS).toBe(45);
    expect(PUBLIC_POLL_SECONDS).toBe(30);
    expect(PUBLIC_LIVE_POLL_SECONDS).toBe(5);
  });
});
