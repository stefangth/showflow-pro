import { describe, expect, it } from 'vitest';
import type { RunOfShowColumn } from '@/types';
import { allColumns, type BuiltinLabels } from './columns';
import { defaultLinkChoice, linkColumnCount, linkColumnRows, toggleLinkColumn } from './linkColumns';

const LABELS: BuiltinLabels = { time: 'Time', duration: 'Length', title: 'Title', artists: 'Artists' };

const col = (key: string, over: Partial<RunOfShowColumn> = {}): RunOfShowColumn => ({
  key,
  label: key.toUpperCase(),
  width: 160,
  visible: true,
  ...over,
});

/** Time, Length, Title, Artists, light, sound (hidden on the sheet), video. */
const all = allColumns(
  {
    columns: [col('light'), col('sound', { visible: false }), col('video')],
    builtin_columns: {},
    column_order: [],
  },
  LABELS,
  true,
);

describe('defaultLinkChoice', () => {
  it('default choice is every visible column but artists', () => {
    expect(defaultLinkChoice(all)).toEqual(['time', 'duration', 'title', 'light', 'video']);
  });

  it('always holds title, even when the sheet hides it', () => {
    const hiddenTitle = allColumns(
      { columns: [col('light')], builtin_columns: { title: { visible: false } }, column_order: [] },
      LABELS,
      true,
    );
    expect(defaultLinkChoice(hiddenTitle)).toEqual(['time', 'duration', 'title', 'light']);
  });
});

describe('linkColumnRows', () => {
  it('rows: title locked_on, artists locked_off, hidden column hidden_on_sheet', () => {
    const rows = linkColumnRows(all, ['title', 'light', 'sound']);
    expect(rows.map((r) => [r.key, r.label, r.state, r.chosen])).toEqual([
      ['time', 'Time', 'off', false],
      ['duration', 'Length', 'off', false],
      ['title', 'Title', 'locked_on', true],
      ['artists', 'Artists', 'locked_off', false],
      ['light', 'LIGHT', 'on', true],
      ['sound', 'SOUND', 'hidden_on_sheet', true],
      ['video', 'VIDEO', 'off', false],
    ]);
  });

  it('title stays chosen when the list misses it', () => {
    const rows = linkColumnRows(all, []);
    expect(rows.find((r) => r.key === 'title')).toMatchObject({ state: 'locked_on', chosen: true });
  });

  it('artists stays locked off even if an old list holds it', () => {
    const rows = linkColumnRows(all, ['title', 'artists']);
    expect(rows.find((r) => r.key === 'artists')).toMatchObject({ state: 'locked_off', chosen: false });
  });

  it('title hidden on the sheet reads hidden_on_sheet', () => {
    const hiddenTitle = allColumns(
      { columns: [], builtin_columns: { title: { visible: false } }, column_order: [] },
      LABELS,
      true,
    );
    expect(linkColumnRows(hiddenTitle, ['title']).find((r) => r.key === 'title')).toMatchObject({
      state: 'hidden_on_sheet',
      chosen: true,
    });
  });
});

describe('linkColumnCount', () => {
  it('count 3 of 5 with one chosen column hidden on the sheet not counted', () => {
    // Visible except artists: time, duration, title, light, video = 5.
    expect(linkColumnCount(all, ['title', 'light', 'video', 'sound'])).toEqual({ shown: 3, total: 5 });
  });

  it('counts title although the list misses it, and never artists', () => {
    expect(linkColumnCount(all, ['artists'])).toEqual({ shown: 1, total: 5 });
  });

  it('title hidden on the sheet is not counted', () => {
    const hiddenTitle = allColumns(
      { columns: [col('light')], builtin_columns: { title: { visible: false } }, column_order: [] },
      LABELS,
      true,
    );
    expect(linkColumnCount(hiddenTitle, ['title', 'light'])).toEqual({ shown: 1, total: 3 });
  });
});

describe('toggleLinkColumn', () => {
  it('adds and removes a key', () => {
    expect(toggleLinkColumn(['title'], 'light', true)).toEqual(['title', 'light']);
    expect(toggleLinkColumn(['title', 'light'], 'light', false)).toEqual(['title']);
  });

  it('toggle keeps a hidden chosen key', () => {
    expect(toggleLinkColumn(['title', 'sound'], 'light', true)).toEqual(['title', 'sound', 'light']);
    expect(toggleLinkColumn(['title', 'sound', 'light'], 'light', false)).toEqual(['title', 'sound']);
  });

  it('title cannot be toggled off', () => {
    expect(toggleLinkColumn(['title', 'light'], 'title', false)).toEqual(['title', 'light']);
    expect(toggleLinkColumn(['light'], 'title', false)).toEqual(['title', 'light']);
  });

  it('artists can never be added', () => {
    expect(toggleLinkColumn(['title'], 'artists', true)).toEqual(['title']);
  });

  it('turning on a key twice keeps it once and never mutates the input', () => {
    const chosen = ['title', 'light'];
    expect(toggleLinkColumn(chosen, 'light', true)).toEqual(['title', 'light']);
    toggleLinkColumn(chosen, 'video', true);
    expect(chosen).toEqual(['title', 'light']);
  });
});
