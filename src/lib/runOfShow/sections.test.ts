import { describe, expect, it } from 'vitest';
import type { RunOfShowRowWithArtists } from '@/data/runOfShow';
import { buildRunOfShowView } from './viewModel';
import { longestItemSeconds, sectionSpans } from './sections';

type Kind = 'item' | 'section' | 'note';
function view(rows: { kind: Kind; title: string; min?: number; timed?: boolean }[], anchor: string | null = '19:30') {
  return buildRunOfShowView({
    rows: rows.map((r, i) => ({
      id: `r${i}`,
      kind: r.kind,
      title: r.title,
      duration_seconds: r.min === undefined ? null : r.min * 60,
      timed: r.timed ?? true,
      cells: {},
      artistIds: [],
    })) as unknown as RunOfShowRowWithArtists[],
    artistNames: [],
    bookedArtistIds: null,
    anchor,
    plannedMinutes: null,
  }).rows;
}

describe('sectionSpans', () => {
  it('spans each section from its first row to the next block', () => {
    const rows = view([
      { kind: 'section', title: 'Pregame' },
      { kind: 'item', title: 'Doors', min: 15 },
      { kind: 'item', title: 'Anthem', min: 3 },
      { kind: 'section', title: 'Game' },
      { kind: 'item', title: 'Half', min: 40 },
      { kind: 'note', title: 'Timeouts' },
    ]);
    expect(sectionSpans(rows)).toEqual([
      { id: 'r0', title: 'Pregame', startOffset: 0, seconds: 1080, startClock: '19:30', endClock: '19:48', itemCount: 2, noteCount: 0 },
      { id: 'r3', title: 'Game', startOffset: 1080, seconds: 2400, startClock: '19:48', endClock: '20:28', itemCount: 1, noteCount: 1 },
    ]);
  });

  it('groups rows before the first section into an untitled block', () => {
    const rows = view([{ kind: 'item', title: 'Walk in', min: 5 }, { kind: 'section', title: 'Act' }]);
    const [first, second] = sectionSpans(rows);
    expect(first).toMatchObject({ id: null, title: '', seconds: 300, itemCount: 1 });
    expect(second).toMatchObject({ id: 'r1', seconds: 0, startClock: '19:35' });
  });

  it('leaves untimed items out of the span and clocks null without an anchor', () => {
    const rows = view([{ kind: 'section', title: 'A' }, { kind: 'item', title: 'x', min: 5, timed: false }], null);
    expect(sectionSpans(rows)[0]).toMatchObject({ seconds: 0, itemCount: 1, startClock: null, endClock: null });
  });

  it('is empty for an empty sheet', () => {
    expect(sectionSpans([])).toEqual([]);
  });
});

describe('longestItemSeconds', () => {
  it('takes the longest timed item', () => {
    const rows = view([{ kind: 'item', title: 'a', min: 2 }, { kind: 'item', title: 'b', min: 40, timed: false }, { kind: 'item', title: 'c', min: 15 }]);
    expect(longestItemSeconds(rows)).toBe(900);
  });
});
