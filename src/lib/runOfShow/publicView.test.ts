import { describe, it, expect } from 'vitest';
import type { RunOfShowPublicSnapshot } from '@/data/runOfShow';
import { publicAnchor, publicViewRows } from './publicView';

const snapshot: RunOfShowPublicSnapshot = {
  show: { program: 'Gala', subProgram: null },
  date: '2026-12-20',
  venue: 'Hall',
  sessions: [
    { number: 1, start: '14:00:00' },
    { number: 3, start: '19:30:00' },
  ],
  columns: [{ key: 'notes', label: 'Notes', width: 200 }],
  rows: [
    { position: 1, kind: 'section', title: 'Act one', durationSeconds: null, cells: {} },
    { position: 2, kind: 'item', title: 'Opening', durationSeconds: 600, cells: { notes: 'Lights <b>down</b>' } },
    { position: 3, kind: 'item', title: 'Song', durationSeconds: 90, cells: { notes: '' } },
    { position: 4, kind: 'note', title: 'Hold', durationSeconds: null, cells: {} },
  ],
  updatedAt: '2026-12-15T10:00:00Z',
  orgKind: 'production',
  allowGerman: false,
};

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
