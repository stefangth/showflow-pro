import { describe, expect, it } from 'vitest';
import type { RunOfShowColumn } from '@/types';
import {
  BUILTIN_COLUMN_KEYS,
  BUILTIN_DEFAULT_WIDTH,
  allColumns,
  canHide,
  effectiveOrder,
  isBuiltinKey,
  moveKey,
  normalizeBuiltinColumns,
  resolveColumns,
  type BuiltinLabels,
} from './columns';

const LABELS: BuiltinLabels = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

const col = (key: string, over: Partial<RunOfShowColumn> = {}): RunOfShowColumn => ({
  key,
  label: key.toUpperCase(),
  width: 160,
  visible: true,
  ...over,
});

const sheet = (over: { columns?: RunOfShowColumn[]; builtin_columns?: unknown; column_order?: unknown } = {}) => ({
  columns: over.columns ?? [],
  builtin_columns: over.builtin_columns ?? {},
  column_order: over.column_order ?? [],
});

const keys = (cols: { key: string }[]) => cols.map((c) => c.key);

describe('isBuiltinKey', () => {
  it('knows the four built-ins and nothing else', () => {
    for (const k of BUILTIN_COLUMN_KEYS) expect(isBuiltinKey(k)).toBe(true);
    expect(isBuiltinKey('col_a')).toBe(false);
    expect(isBuiltinKey('Title')).toBe(false);
  });
});

describe('effectiveOrder', () => {
  it('empty gives time, duration, title, artists, then departments', () => {
    expect(effectiveOrder([], ['a', 'b'])).toEqual(['time', 'duration', 'title', 'artists', 'a', 'b']);
  });

  it.each([null, undefined, 'time', 42, { time: 1 }, [1, 2]])('bad input %j gives the default order', (raw) => {
    expect(effectiveOrder(raw, ['a'])).toEqual(['time', 'duration', 'title', 'artists', 'a']);
  });

  it('unknown key ignored', () => {
    expect(effectiveOrder(['ghost', 'a', 'time', 'duration', 'title', 'artists'], ['a'])).toEqual([
      'a',
      'time',
      'duration',
      'title',
      'artists',
    ]);
  });

  it('duplicate key kept once', () => {
    expect(effectiveOrder(['title', 'time', 'title', 'duration', 'artists', 'time'], [])).toEqual([
      'title',
      'time',
      'duration',
      'artists',
    ]);
  });

  it('missing built-in goes before its default successor', () => {
    // duration is missing: its default successor title is placed, so it goes right before title.
    expect(effectiveOrder(['a', 'time', 'title', 'artists'], ['a'])).toEqual([
      'a',
      'time',
      'duration',
      'title',
      'artists',
    ]);
    // time and duration both missing: each lands before title, in default order.
    expect(effectiveOrder(['title', 'a', 'artists'], ['a'])).toEqual(['time', 'duration', 'title', 'a', 'artists']);
  });

  it('missing built-in with no placed successor among built-ins goes before the first placed department key', () => {
    expect(effectiveOrder(['time', 'duration', 'title', 'b', 'a'], ['a', 'b'])).toEqual([
      'time',
      'duration',
      'title',
      'b',
      'artists',
      'a',
    ]);
  });

  it('missing built-in with no placed successor at all is appended', () => {
    expect(effectiveOrder(['time', 'duration', 'title'], [])).toEqual(['time', 'duration', 'title', 'artists']);
  });

  it('new department column appended at the end even when Notes sits left of Title', () => {
    expect(effectiveOrder(['time', 'duration', 'notes', 'title', 'artists'], ['notes', 'pyro'])).toEqual([
      'time',
      'duration',
      'notes',
      'title',
      'artists',
      'pyro',
    ]);
  });

  it('a department key named like a built-in is never listed twice', () => {
    expect(effectiveOrder([], ['title', 'a', 'a'])).toEqual(['time', 'duration', 'title', 'artists', 'a']);
  });
});

describe('normalizeBuiltinColumns', () => {
  it.each([null, undefined, 'x', 3, [], [{ label: 'A' }]])('non-object %j gives {}', (raw) => {
    expect(normalizeBuiltinColumns(raw)).toEqual({});
  });

  it('keeps valid fields and drops bad entries', () => {
    expect(
      normalizeBuiltinColumns({
        time: { label: '  Clock  ', width: 100, visible: false },
        duration: 'wide',
        title: { label: '   ', width: 79, visible: 'yes', colour: 'red' },
        artists: { width: 481 },
        notes: { label: 'Nope' },
      }),
    ).toEqual({ time: { label: 'Clock', width: 100, visible: false } });
  });

  it('drops a label longer than 100 characters and a non-finite width', () => {
    expect(normalizeBuiltinColumns({ title: { label: 'x'.repeat(101), width: Number.NaN, visible: true } })).toEqual({
      title: { visible: true },
    });
    expect(normalizeBuiltinColumns({ title: { label: 'x'.repeat(100), width: 480 } })).toEqual({
      title: { label: 'x'.repeat(100), width: 480 },
    });
  });
});

describe('resolveColumns / allColumns', () => {
  it('defaults: every built-in visible with its localized label and default width', () => {
    const out = resolveColumns(sheet({ columns: [col('a')] }), LABELS, true);
    expect(out).toEqual([
      { key: 'time', kind: 'time', label: 'Time', defaultLabel: 'Time', customLabel: false, width: 80, visible: true },
      {
        key: 'duration',
        kind: 'duration',
        label: 'Length',
        defaultLabel: 'Length',
        customLabel: false,
        width: 96,
        visible: true,
      },
      { key: 'title', kind: 'title', label: 'Title', defaultLabel: 'Title', customLabel: false, width: 288, visible: true },
      {
        key: 'artists',
        kind: 'artists',
        label: 'Artists',
        defaultLabel: 'Artists',
        customLabel: false,
        width: 192,
        visible: true,
      },
      { key: 'a', kind: 'cell', label: 'A', defaultLabel: null, customLabel: false, width: 160, visible: true },
    ]);
    expect(BUILTIN_DEFAULT_WIDTH).toEqual({ time: 80, duration: 96, title: 288, artists: 192 });
  });

  it('typed label wins, default otherwise', () => {
    const out = resolveColumns(sheet({ builtin_columns: { title: { label: 'Cue' } } }), LABELS, true);
    const title = out.find((c) => c.key === 'title')!;
    expect(title).toMatchObject({ label: 'Cue', defaultLabel: 'Title', customLabel: true });
    expect(out.find((c) => c.key === 'time')).toMatchObject({ label: 'Time', customLabel: false });
  });

  it('hidden dropped (built-in and department), but kept by allColumns', () => {
    const s = sheet({
      columns: [col('a', { visible: false }), col('b')],
      builtin_columns: { duration: { visible: false } },
    });
    expect(keys(resolveColumns(s, LABELS, true))).toEqual(['time', 'title', 'artists', 'b']);
    const all = allColumns(s, LABELS, true);
    expect(keys(all)).toEqual(['time', 'duration', 'title', 'artists', 'a', 'b']);
    expect(all.find((c) => c.key === 'duration')!.visible).toBe(false);
  });

  it('artists dropped when !showArtists', () => {
    expect(keys(resolveColumns(sheet(), LABELS, false))).toEqual(['time', 'duration', 'title']);
    expect(keys(allColumns(sheet(), LABELS, false))).toEqual(['time', 'duration', 'title']);
  });

  it('widths default and clamp', () => {
    const s = sheet({ columns: [col('a', { width: 20 }), col('b', { width: 9999 })], builtin_columns: { title: { width: 200 } } });
    const out = resolveColumns(s, LABELS, true);
    expect(out.find((c) => c.key === 'title')!.width).toBe(200);
    expect(out.find((c) => c.key === 'time')!.width).toBe(80);
    expect(out.find((c) => c.key === 'a')!.width).toBe(80);
    expect(out.find((c) => c.key === 'b')!.width).toBe(480);
  });

  it('follows column_order', () => {
    const s = sheet({ columns: [col('a'), col('b')], column_order: ['b', 'title', 'time', 'a', 'duration', 'artists'] });
    expect(keys(resolveColumns(s, LABELS, true))).toEqual(['b', 'title', 'time', 'a', 'duration', 'artists']);
  });

  it('tolerates a sheet without the A1 fields', () => {
    const out = resolveColumns({ columns: [col('a')], builtin_columns: undefined, column_order: undefined }, LABELS, true);
    expect(keys(out)).toEqual(['time', 'duration', 'title', 'artists', 'a']);
  });
});

describe('canHide', () => {
  it('false for the last non-artists column, true for artists', () => {
    const s = sheet({
      columns: [col('a', { visible: false })],
      builtin_columns: { time: { visible: false }, duration: { visible: false } },
    });
    const all = allColumns(s, LABELS, true);
    expect(canHide(all, 'title')).toBe(false);
    expect(canHide(all, 'artists')).toBe(true);
  });

  it('true while another non-artists column is visible', () => {
    const all = allColumns(sheet({ columns: [col('a')] }), LABELS, true);
    for (const k of ['time', 'duration', 'title', 'artists', 'a']) expect(canHide(all, k)).toBe(true);
  });

  it('false for the last visible department column when every built-in but artists is hidden', () => {
    const s = sheet({
      columns: [col('a')],
      builtin_columns: { time: { visible: false }, duration: { visible: false }, title: { visible: false } },
    });
    expect(canHide(allColumns(s, LABELS, true), 'a')).toBe(false);
  });
});

describe('moveKey (the SQL move_run_of_show_column cases)', () => {
  const DEFAULT = ['time', 'duration', 'title', 'artists'];

  it('built-in key moves past a department column', () => {
    const all = allColumns(sheet({ columns: [col('a')] }), LABELS, true);
    expect(moveKey(all, 'artists', 1)).toEqual(['time', 'duration', 'title', 'a', 'artists']);
    expect(moveKey(all, 'a', -1)).toEqual(['time', 'duration', 'title', 'a', 'artists']);
    expect(moveKey(all, 'title', -1)).toEqual(['time', 'title', 'duration', 'artists', 'a']);
  });

  it('hidden neighbour skipped (swap, the hidden column stays put)', () => {
    const all = allColumns(
      sheet({ columns: [col('a', { visible: false }), col('b')], builtin_columns: { duration: { visible: false } } }),
      LABELS,
      true,
    );
    expect(moveKey(all, 'title', -1)).toEqual(['title', 'duration', 'time', 'artists', 'a', 'b']);
    expect(moveKey(all, 'artists', 1)).toEqual(['time', 'duration', 'title', 'b', 'a', 'artists']);
  });

  it('no-op at the ends', () => {
    const all = allColumns(sheet({ columns: [col('a')] }), LABELS, true);
    expect(moveKey(all, 'time', -1)).toEqual([...DEFAULT, 'a']);
    expect(moveKey(all, 'a', 1)).toEqual([...DEFAULT, 'a']);
  });

  it('no-op when only hidden columns lie beyond', () => {
    const all = allColumns(sheet({ builtin_columns: { time: { visible: false } } }), LABELS, true);
    expect(moveKey(all, 'duration', -1)).toEqual(DEFAULT);
  });

  it('column_order with an unknown key and a missing key still moves correctly', () => {
    const all = allColumns(
      sheet({ columns: [col('a'), col('b')], column_order: ['ghost', 'a', 'time', 'title', 'artists'] }),
      LABELS,
      true,
    );
    // effective: a, time, duration, title, artists, b
    expect(keys(all)).toEqual(['a', 'time', 'duration', 'title', 'artists', 'b']);
    expect(moveKey(all, 'duration', -1)).toEqual(['a', 'duration', 'time', 'title', 'artists', 'b']);
    expect(moveKey(all, 'b', -1)).toEqual(['a', 'time', 'duration', 'title', 'b', 'artists']);
  });

  it('unknown key leaves the order alone', () => {
    const all = allColumns(sheet(), LABELS, true);
    expect(moveKey(all, 'ghost', 1)).toEqual(DEFAULT);
  });
});
