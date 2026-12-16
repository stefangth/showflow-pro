import { describe, expect, it } from 'vitest';
import { buildRunOfShowView } from './viewModel';
import { myMoments, viewForMyDate, wholeMinutes } from './myMoments';
import type { RunOfShowRowWithArtists } from '@/data/runOfShow';

function row(
  id: string,
  kind: 'item' | 'section' | 'note',
  duration: number | null,
  artistIds: string[] = [],
): RunOfShowRowWithArtists {
  return {
    id, kind, title: `T ${id}`, duration_seconds: duration, artistIds, cells: {},
    position: 0, sheet_id: 's1', org_id: 'o1', created_at: '', updated_at: '',
  } as unknown as RunOfShowRowWithArtists;
}

const view = (rows: RunOfShowRowWithArtists[], anchor: string | null) =>
  buildRunOfShowView({
    rows,
    artistNames: [
      { artist_id: 'me', name: 'Me' },
      { artist_id: 'a2', name: 'Jonas' },
      { artist_id: 'a3', name: '' },
    ],
    bookedArtistIds: null,
    anchor,
    plannedMinutes: null,
  }).rows;

describe('myMoments', () => {
  it('returns only item rows the artist is on, with clock times and co-artists', () => {
    const rows = [
      row('s', 'section', null, ['me']),
      row('r1', 'item', 720),
      row('r2', 'item', 360, ['me', 'a2', 'a3']),
      row('n', 'note', 60, ['me']),
      row('r3', 'item', 240, ['me']),
    ];
    const moments = myMoments(view(rows, '19:30'), 'me');
    expect(moments.map((m) => m.rowId)).toEqual(['r2', 'r3']);
    expect(moments[0]).toMatchObject({ startClock: '19:42', offsetSeconds: 720, durationSeconds: 360, withNames: ['Jonas'] });
    expect(moments[1]).toMatchObject({ startClock: '19:48', withNames: [] });
  });

  it('keeps offsets but no clock when there is no anchor', () => {
    const moments = myMoments(view([row('r1', 'item', 600), row('r2', 'item', 60, ['me'])], null), 'me');
    expect(moments[0]).toMatchObject({ startClock: null, offsetSeconds: 600 });
  });

  it('is empty when the artist is on no row', () => {
    expect(myMoments(view([row('r1', 'item', 60, ['a2'])], '20:00'), 'me')).toEqual([]);
  });
});

describe('wholeMinutes', () => {
  it('rounds down and floors at zero', () => {
    expect(wholeMinutes(719)).toBe(11);
    expect(wholeMinutes(0)).toBe(0);
    expect(wholeMinutes(null)).toBe(0);
    expect(wholeMinutes(-30)).toBe(0);
  });
});

describe('viewForMyDate', () => {
  it('anchors on session 1 and finds the moments', () => {
    const res = viewForMyDate(
      {
        showDateId: 'd1', date: '2026-12-19', session_1: '19:30:00', session_2: '22:00:00', session_3: null,
        duration_minutes: 30, venue: null, show: null, bookingStatus: 'confirmed',
        sheet: { id: 's1', updated_at: '' },
        rows: [row('r1', 'item', 600), row('r2', 'item', 600, ['me'])],
      },
      'me',
    );
    expect(res.anchor).toBe('19:30:00');
    expect(res.moments.map((m) => m.startClock)).toEqual(['19:40']);
    expect(res.view.totalSeconds).toBe(1200);
    expect(res.view.delta).toEqual({ deltaSeconds: -600, state: 'under' });
  });
});
