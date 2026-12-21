import { describe, expect, it } from 'vitest';
import type { RunOfShowRowWithArtists } from '@/data/runOfShow';
import { buildRunOfShowView } from './viewModel';
import { findProblems, type ProblemsInput } from './problems';

type Kind = 'item' | 'section' | 'note';
type R = { kind: Kind; title: string; min?: number; timed?: boolean; artists?: string[] };

function input(
  rows: R[],
  opts: { booked?: { artistId: string; name: string }[] | null; planned?: number | null; anchor?: string | null } = {},
): ProblemsInput {
  const booked = opts.booked === undefined ? [] : opts.booked;
  const anchor = opts.anchor === undefined ? '19:30' : opts.anchor;
  const view = buildRunOfShowView({
    rows: rows.map((r, i) => ({
      id: `r${i}`,
      kind: r.kind,
      title: r.title,
      duration_seconds: r.kind === 'item' ? (r.min ?? 5) * 60 : null,
      timed: r.timed ?? true,
      cells: {},
      artistIds: r.artists ?? [],
    })) as unknown as RunOfShowRowWithArtists[],
    artistNames: [
      { artist_id: 'a1', name: 'Jordan Reyes' },
      { artist_id: 'a2', name: 'Marcus Bell' },
      { artist_id: 'a3', name: 'Sam Ortiz' },
    ],
    bookedArtistIds: booked === null ? null : new Set(booked.map((b) => b.artistId)),
    anchor,
    plannedMinutes: opts.planned ?? null,
  });
  return { rows: view.rows, totalSeconds: view.totalSeconds, delta: view.delta, anchor, booked };
}

describe('findProblems', () => {
  it('is empty for a clean sheet', () => {
    expect(findProblems(input([{ kind: 'item', title: 'Doors', min: 15 }], { planned: 15 }))).toEqual([]);
  });

  it('flags a linked artist who is no longer booked, as risk', () => {
    const out = findProblems(
      input([{ kind: 'item', title: 'Halftime', min: 15, artists: ['a1', 'a2'] }], {
        booked: [{ artistId: 'a2', name: 'Marcus Bell' }],
      }),
    );
    expect(out).toEqual([
      { kind: 'notBooked', tone: 'risk', rowId: 'r0', artistId: 'a1', name: 'Jordan Reyes', rowTitle: 'Halftime', startClock: '19:30' },
    ]);
  });

  it('flags running over the planned length with both end clocks', () => {
    const out = findProblems(input([{ kind: 'section', title: 'Game' }, { kind: 'item', title: 'Half', min: 128 }], { planned: 120 }));
    expect(out).toEqual([
      { kind: 'overPlan', tone: 'waiting', rowId: 'r0', seconds: 480, endClock: '21:38', plannedEndClock: '21:30' },
    ]);
  });

  it('does not flag running under the plan', () => {
    expect(findProblems(input([{ kind: 'item', title: 'Half', min: 30 }], { planned: 120 }))).toEqual([]);
  });

  it('flags timed items at 0:00 and untitled items, not untimed or notes or sections', () => {
    const out = findProblems(
      input([
        { kind: 'section', title: '' },
        { kind: 'item', title: 'Lineups', min: 0 },
        { kind: 'item', title: 'Parking', min: 0, timed: false },
        { kind: 'item', title: '  ', min: 2 },
        { kind: 'note', title: '' },
      ]),
    );
    expect(out.map((p) => [p.kind, 'rowId' in p ? p.rowId : null])).toEqual([
      ['noLength', 'r1'],
      ['untitled', 'r3'],
    ]);
  });

  it('flags a booked artist on no row once the sheet links anyone', () => {
    const booked = [
      { artistId: 'a2', name: 'Marcus Bell' },
      { artistId: 'a3', name: 'Sam Ortiz' },
    ];
    expect(findProblems(input([{ kind: 'item', title: 'Mascot', min: 2, artists: ['a2'] }], { booked }))).toEqual([
      { kind: 'notOnRow', tone: 'waiting', artistId: 'a3', name: 'Sam Ortiz' },
    ]);
    // A sheet that links nobody does not use artist rows: no flag.
    expect(findProblems(input([{ kind: 'item', title: 'Mascot', min: 2 }], { booked }))).toEqual([]);
  });

  it('skips booking checks when bookings are unknown', () => {
    expect(findProblems(input([{ kind: 'item', title: 'Halftime', min: 15, artists: ['a1'] }], { booked: null }))).toEqual([]);
  });

  it('orders risk first, then over plan, then rows in sheet order, then people', () => {
    const out = findProblems(
      input(
        [
          { kind: 'item', title: '', min: 2, artists: ['a2'] },
          { kind: 'item', title: 'Lineups', min: 0 },
          { kind: 'item', title: 'Halftime', min: 200, artists: ['a1'] },
        ],
        { booked: [{ artistId: 'a2', name: 'Marcus Bell' }, { artistId: 'a3', name: 'Sam Ortiz' }], planned: 120 },
      ),
    );
    expect(out.map((p) => p.kind)).toEqual(['notBooked', 'overPlan', 'untitled', 'noLength', 'notOnRow']);
  });

  it('lands over plan on the first row without sections', () => {
    const out = findProblems(input([{ kind: 'item', title: 'Half', min: 130 }], { planned: 120 }));
    expect(out[0]).toMatchObject({ kind: 'overPlan', rowId: 'r0' });
  });

  it('leaves clocks null without an anchor', () => {
    const out = findProblems(input([{ kind: 'item', title: 'Half', min: 130 }], { planned: 120, anchor: null }));
    expect(out[0]).toMatchObject({ kind: 'overPlan', endClock: null, plannedEndClock: null, seconds: 600 });
  });
});
