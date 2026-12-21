import { describe, expect, it } from 'vitest';
import type { ActualRow } from './actuals';
import { buildActualsCsv, type ActualsExportLabels } from './exportActualsCsv';
import { exportFileName } from './exportCsv';

const labels: ActualsExportLabels = {
  kind: 'Kind',
  kinds: { item: 'Item', section: 'Section' },
  title: 'Title',
  plannedStart: 'Planned start',
  actualStart: 'Actual start',
  plannedLength: 'Planned length',
  actualLength: 'Actual length',
  difference: 'Difference',
  early: 'early',
  onTime: 'On time',
  notPlayed: 'Not played',
  removed: 'Removed',
};

// 19:30:00 Berlin (UTC+1) on 19 Dec 2026.
const T0 = Date.parse('2026-12-19T18:30:00Z');
function item(over: Partial<Extract<ActualRow, { kind: 'item' }>>): ActualRow {
  return {
    kind: 'item', key: 'k', title: 'Row', removed: false, played: true, skipped: false, plannedStartMs: T0,
    actualStartMs: T0 + 65_000, plannedSeconds: 900, actualSeconds: 940, diffSeconds: 40,
    tone: 'waiting', earlyShare: 0, lateShare: 0.5, ...over,
  };
}
const rows: ActualRow[] = [
  { kind: 'section', key: 's', title: 'Act one' },
  item({ title: 'Walk in music' }),
  item({ title: 'Opening number', plannedSeconds: 300, actualSeconds: 285, diffSeconds: -15, tone: 'neutral' }),
  item({ title: '=SUM(A1)', diffSeconds: 0, tone: 'neutral' }),
  item({ title: 'Skipped', actualStartMs: null, actualSeconds: null, diffSeconds: null, played: false }),
  item({ title: 'Gone', removed: true, plannedStartMs: null }),
];

describe('buildActualsCsv', () => {
  const csv = buildActualsCsv({ rows, zone: 'Europe/Berlin', labels, delimiter: ',' });
  const lines = csv.split('\r\n');

  it('starts with the BOM and the header', () => {
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(lines[0]).toBe('\uFEFFKind,Title,Planned start,Actual start,Planned length,Actual length,Difference');
  });

  it('prints items with planned HH:MM, actual HH:MM:SS and a signed difference', () => {
    expect(lines[2]).toBe('Item,Walk in music,19:30,19:31:05,15:00,15:40,+0:40');
    expect(lines[3]).toBe('Item,Opening number,19:30,19:31:05,5:00,4:45,0:15 early');
  });

  it('a section has only kind and title', () => {
    expect(lines[1]).toBe('Section,Act one');
  });

  it('defuses formulas, and marks on time, not played and removed rows', () => {
    expect(lines[4].startsWith("Item,'=SUM(A1),")).toBe(true);
    expect(lines[4].endsWith('On time')).toBe(true);
    expect(lines[5]).toBe('Item,Skipped,19:30,,15:00,,Not played');
    expect(lines[6].startsWith('Item,Gone (Removed),,19:31:05,')).toBe(true);
  });

  it('German uses semicolons, and clocks follow the zone', () => {
    const de = buildActualsCsv({ rows: [rows[1]], zone: 'America/New_York', labels, delimiter: ';' });
    expect(de.split('\r\n')[1]).toBe('Item;Walk in music;13:30;13:31:05;15:00;15:40;+0:40');
  });
});

describe('exportFileName variant', () => {
  const base = { stem: 'run-of-show', dateIso: '2026-12-15', showTitle: 'Gala', ext: 'csv' as const };
  it('adds -actual before the extension', () => {
    expect(exportFileName({ ...base, variant: 'actual' })).toBe('run-of-show-2026-12-15-gala-actual.csv');
    expect(exportFileName({ ...base, session: 2, variant: 'actual' })).toBe('run-of-show-2026-12-15-gala-s2-actual.csv');
  });
  it('is unchanged without a variant', () => {
    expect(exportFileName(base)).toBe('run-of-show-2026-12-15-gala.csv');
  });
});

describe('exportFileName run', () => {
  const base = { stem: 'run-of-show', dateIso: '2026-12-15', showTitle: 'Gala', ext: 'pdf' as const };
  it('names the run before the variant and leaves other names unchanged', () => {
    expect(exportFileName({ ...base, run: '2026-12-14', variant: 'actual' })).toBe('run-of-show-2026-12-15-gala-2026-12-14-actual.pdf');
    expect(exportFileName({ ...base, run: null, variant: 'actual' })).toBe('run-of-show-2026-12-15-gala-actual.pdf');
  });
});
