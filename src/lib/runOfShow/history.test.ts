import { describe, it, expect } from 'vitest';
import type { RunOfShowVersion } from '@/data/runOfShow';
import { setViewerFormat } from '@/lib/dates';
import { groupVersionsByDay, summaryClauses, checkpointReasonKey, versionTime, nameInitials } from './history';

const v = (id: string, lastEditAt: string, createdAt: string = lastEditAt): RunOfShowVersion => ({
  id,
  kind: 'session',
  label: null,
  reason: null,
  meta: {},
  summary: null,
  createdAt,
  lastEditAt,
  createdByName: null,
  editorNames: [],
  hasAfter: true,
});

describe('groupVersionsByDay', () => {
  it('splits at local midnight and names today and yesterday', () => {
    const now = new Date(2026, 11, 16, 12, 0);
    const groups = groupVersionsByDay(
      [
        v('a', new Date(2026, 11, 16, 0, 5).toISOString()),
        v('b', new Date(2026, 11, 15, 23, 55).toISOString()),
        v('c', new Date(2026, 11, 15, 8, 0).toISOString()),
        v('d', new Date(2026, 11, 10, 9, 0).toISOString()),
      ],
      now,
      'en',
    );
    expect(groups.map((g) => [g.dayLabel === 'today' || g.dayLabel === 'yesterday' ? g.dayLabel : 'date', g.items.map((i) => i.id)])).toEqual([
      ['today', ['a']],
      ['yesterday', ['b', 'c']],
      ['date', ['d']],
    ]);
    expect(groups[2].dayLabel).toContain('10');
  });

  it('writes the day label in the viewer date order', () => {
    const now = new Date(2026, 11, 16, 12, 0);
    const older = [v('d', new Date(2026, 11, 10, 9, 0).toISOString())];
    expect(groupVersionsByDay(older, now, 'en')[0].dayLabel).toBe('Thursday 10 December');
    setViewerFormat({ dateOrder: 'mdy', clock: 'h12' });
    try {
      expect(groupVersionsByDay(older, now, 'en')[0].dayLabel).toBe('Thursday, December 10');
    } finally {
      setViewerFormat(null);
    }
  });

  it('groups by the last edit time, not the creation time', () => {
    const now = new Date(2026, 11, 16, 12, 0);
    const groups = groupVersionsByDay(
      [v('a', new Date(2026, 11, 16, 0, 10).toISOString(), new Date(2026, 11, 15, 23, 50).toISOString())],
      now,
      'en',
    );
    expect(groups.map((g) => g.dayLabel)).toEqual(['today']);
  });

  it('returns nothing for no entries', () => {
    expect(groupVersionsByDay([], new Date(), 'en')).toEqual([]);
  });
});

describe('summaryClauses', () => {
  const columns = [{ key: 'sound', label: 'Sound' }];

  it('keeps the two biggest counts, biggest first', () => {
    const out = summaryClauses({ lengths: 3, rows_added: 2, titles: 1 }, columns);
    expect(out.map((c) => c.key)).toEqual(['history.summary.lengths', 'history.summary.rowsAdded']);
    expect(out[0].values).toEqual({ count: 3 });
  });

  it('labels cells by the column label and falls back to the key', () => {
    const out = summaryClauses({ cells: { sound: 4, gone: 2 } }, columns);
    expect(out).toEqual([
      { key: 'history.summary.cells', values: { count: 4, column: 'Sound' } },
      { key: 'history.summary.cells', values: { count: 2, column: 'gone' } },
    ]);
  });

  it('names the first moved title, else counts', () => {
    expect(summaryClauses({ rows_moved: 1, moved: ['Opener'] }, [])).toEqual([
      { key: 'history.summary.rowsMovedTitle', values: { count: 1, title: 'Opener' } },
    ]);
    expect(summaryClauses({ rows_moved: 4 }, [])[0].key).toBe('history.summary.rowsMoved');
  });

  it('names a single renamed column, and counts several', () => {
    expect(summaryClauses({ columns_renamed: 1, renamed: ['Cue'] }, [])).toEqual([
      { key: 'history.summary.renamed', values: { count: 1, label: 'Cue' } },
    ]);
    expect(summaryClauses({ columns_renamed: 2, renamed: ['Cue', 'Lights'] }, [])).toEqual([
      { key: 'history.summary.columnsRenamed', values: { count: 2 } },
    ]);
  });

  it('counts hidden, shown and moved columns', () => {
    expect(summaryClauses({ columns_hidden: 3, columns_moved: 2, columns_shown: 1 }, [])).toEqual([
      { key: 'history.summary.columnsHidden', values: { count: 3 } },
      { key: 'history.summary.columnsMoved', values: { count: 2 } },
    ]);
    expect(summaryClauses({ columns_shown: 1 }, [])).toEqual([
      { key: 'history.summary.columnsShown', values: { count: 1 } },
    ]);
  });

  it('returns nothing for an empty or missing summary', () => {
    expect(summaryClauses({}, [])).toEqual([]);
    expect(summaryClauses(null, [])).toEqual([]);
  });
});

describe('checkpointReasonKey', () => {
  it.each([
    ['before_copy', 'history.reason.beforeCopy'],
    ['before_clear', 'history.reason.beforeClear'],
    ['before_restore', 'history.reason.beforeRestore'],
    ['before_live', 'history.reason.beforeLive'],
    ['before_template', 'history.reason.beforeTemplate'],
    ['before_import', 'history.reason.beforeImport'],
    ['something_else', 'history.reason.other'],
    [null, 'history.reason.other'],
  ])('%s', (reason, key) => {
    expect(checkpointReasonKey(reason)).toBe(key);
  });
});

describe('versionTime', () => {
  it('is the last edit for a session and the creation time otherwise', () => {
    const base = { createdAt: '2026-12-16T10:00:00Z', lastEditAt: '2026-12-16T10:05:00Z' };
    expect(versionTime({ ...base, kind: 'session' })).toBe('2026-12-16T10:05:00Z');
    expect(versionTime({ ...base, kind: 'checkpoint' })).toBe('2026-12-16T10:00:00Z');
    expect(versionTime({ ...base, kind: 'named' })).toBe('2026-12-16T10:00:00Z');
  });
});

describe('nameInitials', () => {
  it('takes the first and last initial, or nothing', () => {
    expect(nameInitials('Lena Maria Hoffmann')).toBe('LH');
    expect(nameInitials('stefan')).toBe('S');
    expect(nameInitials('  ')).toBe('');
    expect(nameInitials(null)).toBe('');
  });
});
