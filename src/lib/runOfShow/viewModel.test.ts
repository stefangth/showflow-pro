import { describe, expect, it } from 'vitest';
import type { RunOfShowRowWithArtists } from '@/data/runOfShow';
import { buildRunOfShowView, clampColumnWidth, notTimedHostKey } from './viewModel';

const row = (
  id: string,
  kind: 'item' | 'section' | 'note',
  duration: number | null,
  extra: Partial<RunOfShowRowWithArtists> = {},
): RunOfShowRowWithArtists =>
  ({
    id,
    kind,
    title: `T ${id}`,
    duration_seconds: duration,
    cells: {},
    artistIds: [],
    ...extra,
  }) as unknown as RunOfShowRowWithArtists;

const base = {
  artistNames: [],
  bookedArtistIds: null,
  anchor: null,
  plannedMinutes: null,
};

describe('buildRunOfShowView', () => {
  const rows = [row('a', 'item', 300), row('s', 'section', null), row('b', 'item', 120)];

  it('computes clocks and total from an anchor', () => {
    const view = buildRunOfShowView({ ...base, rows, anchor: '19:30' });
    expect(view.rows.map((r) => r.startClock)).toEqual(['19:30', '19:35', '19:35']);
    expect(view.totalSeconds).toBe(420);
  });

  it('carries the library segment tag, null when the row has none', () => {
    const view = buildRunOfShowView({
      ...base,
      rows: [row('a', 'item', 60, { sourceSegmentId: 'seg-1' }), row('b', 'item', 60)],
    });
    expect(view.rows.map((r) => r.sourceSegmentId)).toEqual(['seg-1', null]);
  });

  it('gives null clocks and relative offsets without an anchor', () => {
    const view = buildRunOfShowView({ ...base, rows });
    expect(view.rows.map((r) => r.startClock)).toEqual([null, null, null]);
    expect(view.rows.map((r) => r.offsetSeconds)).toEqual([0, 300, 300]);
    expect(view.delta).toBeNull();
  });

  it('carries timed, leaves untimed rows out of the total and counts them', () => {
    const view = buildRunOfShowView({
      ...base,
      rows: [
        row('w', 'item', 1800, { timed: false }),
        row('s', 'section', null, { timed: false }),
        row('o', 'item', 720),
      ],
      anchor: '19:30',
      plannedMinutes: 12,
    });
    expect(view.rows.map((r) => r.timed)).toEqual([false, true, true]);
    expect(view.rows.map((r) => r.startClock)).toEqual(['19:30', '19:30', '19:30']);
    expect(view.totalSeconds).toBe(720);
    expect(view.untimedCount).toBe(1);
    expect(view.delta).toEqual({ deltaSeconds: 0, state: 'on' });
  });

  it('passes planDelta through', () => {
    const view = buildRunOfShowView({ ...base, rows, plannedMinutes: 10 });
    expect(view.delta).toEqual({ deltaSeconds: -180, state: 'under' });
  });

  it('flags artists missing from the booked set', () => {
    const r = row('a', 'item', 60, { artistIds: ['x', 'y'] });
    const view = buildRunOfShowView({
      ...base,
      rows: [r],
      artistNames: [
        { artist_id: 'x', name: 'Xena' },
        { artist_id: 'y', name: 'Yan' },
      ],
      bookedArtistIds: new Set(['x']),
    });
    expect(view.rows[0].artists).toEqual([
      { artistId: 'x', name: 'Xena', stillBooked: true },
      { artistId: 'y', name: 'Yan', stillBooked: false },
    ]);
  });

  it('treats everyone as booked when bookings are unknown', () => {
    const r = row('a', 'item', 60, { artistIds: ['x'] });
    const view = buildRunOfShowView({ ...base, rows: [r], bookedArtistIds: null });
    expect(view.rows[0].artists[0].stillBooked).toBe(true);
  });

  it('falls back to an empty name and sorts nameless artists last', () => {
    const r = row('a', 'item', 60, { artistIds: ['ghost', 'x'] });
    const view = buildRunOfShowView({
      ...base,
      rows: [r],
      artistNames: [{ artist_id: 'x', name: 'Xena' }],
    });
    expect(view.rows[0].artists.map((a) => [a.artistId, a.name])).toEqual([
      ['x', 'Xena'],
      ['ghost', ''],
    ]);
  });

  it('drops non-string cell values', () => {
    const r = row('a', 'item', 60, {
      cells: { audio: 'mic', light: 5, video: null, notes: { a: 1 } } as unknown as Record<string, string>,
    });
    const view = buildRunOfShowView({ ...base, rows: [r] });
    expect(view.rows[0].cells).toEqual({ audio: 'mic' });
  });
});

describe('notTimedHostKey', () => {
  const c = (key: string, kind: string = key) => ({ key, kind });
  it('puts the marker under Length when it is shown, wherever it sits', () => {
    expect(notTimedHostKey([c('notes', 'cell'), c('title'), c('duration'), c('time')])).toBe('duration');
  });
  it('falls back to Time, then Title, then the first column', () => {
    expect(notTimedHostKey([c('title'), c('time')])).toBe('time');
    expect(notTimedHostKey([c('notes', 'cell'), c('title')])).toBe('title');
    expect(notTimedHostKey([c('notes', 'cell'), c('audio', 'cell')])).toBe('notes');
    expect(notTimedHostKey([])).toBeNull();
  });
});

describe('clampColumnWidth', () => {
  it('clamps to 80..480 and rounds', () => {
    expect(clampColumnWidth(10)).toBe(80);
    expect(clampColumnWidth(9999)).toBe(480);
    expect(clampColumnWidth(160.6)).toBe(161);
    expect(clampColumnWidth(Number.NaN)).toBe(80);
  });
});
