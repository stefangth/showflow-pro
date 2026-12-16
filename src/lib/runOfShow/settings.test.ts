import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DEPARTMENT_COLUMNS,
  RUN_OF_SHOW_COLUMNS_KEY,
  RUN_OF_SHOW_ARTIST_ACCESS_KEY,
  RUN_OF_SHOW_DEFAULTS_FALLBACK,
  RUN_OF_SHOW_DEFAULTS_KEY,
  RUN_OF_SHOW_SETTINGS_FALLBACK,
  RUN_OF_SHOW_SETTING_KEYS,
  RUN_OF_SHOW_SHARE_LINKS_KEY,
  builtinDraft,
  builtinValue,
  columnsDraftError,
  defaultDepartmentColumns,
  hasVisibleStartingColumn,
  normalizeStartingColumns,
  startingColumnsDraftError,
  startingColumnsValue,
  newColumnKey,
  normalizeColumns,
  normalizeDefaults,
  normalizeSwitch,
  runOfShowSettingsErrorKey,
  withSettingValue,
} from './settings';

describe('RUN_OF_SHOW_SETTING_KEYS', () => {
  it('names the four app_settings keys', () => {
    expect(RUN_OF_SHOW_SETTING_KEYS).toEqual([
      'run_of_show_columns',
      'run_of_show_defaults',
      'run_of_show_share_links',
      'run_of_show_artist_access',
    ]);
  });
});

describe('defaultDepartmentColumns', () => {
  it('matches the localized defaults of ensure_run_of_show_sheet', () => {
    expect(defaultDepartmentColumns('en').map((c) => c.label)).toEqual(['Audio', 'Light', 'Video', 'Notes']);
    expect(defaultDepartmentColumns('de').map((c) => c.label)).toEqual(['Ton', 'Licht', 'Video', 'Notizen']);
    expect(defaultDepartmentColumns('de').map((c) => c.key)).toEqual(['audio', 'light', 'video', 'notes']);
    expect(DEFAULT_DEPARTMENT_COLUMNS.en.every((c) => c.width === 160 && c.visible)).toBe(true);
  });

  it('returns a fresh copy each call', () => {
    const a = defaultDepartmentColumns('en');
    a[0].label = 'Changed';
    expect(defaultDepartmentColumns('en')[0].label).toBe('Audio');
  });
});

describe('normalizeColumns', () => {
  const good = [{ key: 'audio', label: 'Sound', width: 160, visible: false }];

  it('keeps a valid array, including an empty one', () => {
    expect(normalizeColumns(good)).toEqual(good);
    expect(normalizeColumns([])).toEqual([]);
  });

  it('answers null for anything not stored or malformed', () => {
    expect(normalizeColumns(null)).toBeNull();
    expect(normalizeColumns(undefined)).toBeNull();
    expect(normalizeColumns({})).toBeNull();
    expect(normalizeColumns([{ key: 'a', label: 'A' }])).toBeNull();
    expect(normalizeColumns([{ key: 'a', label: '  ', width: 160, visible: true }])).toBeNull();
    expect(normalizeColumns([{ key: '', label: 'A', width: 160, visible: true }])).toBeNull();
    expect(
      normalizeColumns([
        { key: 'a', label: 'A', width: 160, visible: true },
        { key: 'a', label: 'B', width: 160, visible: true },
      ]),
    ).toBeNull();
  });

  it('refuses more than 12 columns', () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ key: `k${i}`, label: `L${i}`, width: 160, visible: true }));
    expect(normalizeColumns(many)).toBeNull();
    expect(normalizeColumns(many.slice(0, 12))).toHaveLength(12);
  });
});

describe('normalizeDefaults', () => {
  it('reads a good value', () => {
    expect(normalizeDefaults({ item_seconds: 90, share_expiry: 'week_after' })).toEqual({
      itemSeconds: 90,
      shareExpiry: 'week_after',
    });
  });

  it('falls back per field on bad values', () => {
    expect(normalizeDefaults(null)).toEqual(RUN_OF_SHOW_DEFAULTS_FALLBACK);
    expect(normalizeDefaults({ item_seconds: -1, share_expiry: 'never' })).toEqual(RUN_OF_SHOW_DEFAULTS_FALLBACK);
    expect(normalizeDefaults({ item_seconds: 86401 })).toEqual(RUN_OF_SHOW_DEFAULTS_FALLBACK);
    expect(normalizeDefaults({ item_seconds: 1.5, share_expiry: 'show_day' })).toEqual({
      itemSeconds: 300,
      shareExpiry: 'show_day',
    });
    expect(normalizeDefaults({ item_seconds: 0 })).toEqual({ itemSeconds: 0, shareExpiry: 'day_after' });
  });

  it('defaults to five minutes and the day after', () => {
    expect(RUN_OF_SHOW_DEFAULTS_FALLBACK).toEqual({ itemSeconds: 300, shareExpiry: 'day_after' });
  });
});

describe('normalizeSwitch', () => {
  it('is off only for a stored false, like the SQL helpers', () => {
    expect(normalizeSwitch(false)).toBe(false);
    expect(normalizeSwitch(true)).toBe(true);
    expect(normalizeSwitch(null)).toBe(true);
    expect(normalizeSwitch(undefined)).toBe(true);
    expect(normalizeSwitch('false')).toBe(true);
  });
});

describe('newColumnKey', () => {
  it('builds col_ plus eight lowercase letters or digits', () => {
    expect(newColumnKey([])).toMatch(/^col_[a-z0-9]{8}$/);
  });

  it('never repeats an existing key', () => {
    let calls = 0;
    // The first draw always lands on "a", the second on "b".
    const random = () => (calls++ < 8 ? 0 : 1 / 36);
    expect(newColumnKey(['col_aaaaaaaa'], random)).toBe('col_bbbbbbbb');
  });
});

describe('columnsDraftError', () => {
  it('accepts a valid list', () => {
    expect(columnsDraftError([{ key: 'a', label: 'A', width: 160, visible: true }])).toBeNull();
    expect(columnsDraftError([])).toBeNull();
  });

  it('names the first problem', () => {
    expect(columnsDraftError([{ key: 'a', label: ' ', width: 160, visible: true }])).toBe('blank');
    expect(columnsDraftError([{ key: 'a', label: 'x'.repeat(101), width: 160, visible: true }])).toBe('tooLong');
    const many = Array.from({ length: 13 }, (_, i) => ({ key: `k${i}`, label: 'L', width: 160, visible: true }));
    expect(columnsDraftError(many)).toBe('tooMany');
  });
});

describe('runOfShowSettingsErrorKey', () => {
  it('maps the guard, the sample guard, RLS and the RPC refusal', () => {
    expect(runOfShowSettingsErrorKey({ message: 'run_of_show_setting_invalid', code: '22023' })).toBe('errors.invalid');
    expect(runOfShowSettingsErrorKey(new Error('sample_read_only'))).toBe('errors.sampleReadOnly');
    expect(runOfShowSettingsErrorKey({ message: 'run_of_show_forbidden', code: '42501' })).toBe('errors.forbidden');
    expect(
      runOfShowSettingsErrorKey({ message: 'new row violates row-level security policy for table "app_settings"' }),
    ).toBe('errors.forbidden');
    expect(runOfShowSettingsErrorKey({ message: 'x', code: '42501' })).toBe('errors.forbidden');
    expect(runOfShowSettingsErrorKey(new Error('boom'))).toBe('errors.generic');
    expect(runOfShowSettingsErrorKey(null)).toBe('errors.generic');
  });
});

describe('withSettingValue', () => {
  it('applies one key and keeps the others', () => {
    const next = withSettingValue(RUN_OF_SHOW_SETTINGS_FALLBACK, RUN_OF_SHOW_DEFAULTS_KEY, {
      item_seconds: 90,
      share_expiry: 'week_after',
    });
    expect(next.defaults).toEqual({ itemSeconds: 90, shareExpiry: 'week_after' });
    expect(next.shareLinks).toBe(true);
    expect(next.columns).toBeNull();
  });

  it('normalizes the switches like a read', () => {
    expect(withSettingValue(RUN_OF_SHOW_SETTINGS_FALLBACK, RUN_OF_SHOW_SHARE_LINKS_KEY, false).shareLinks).toBe(false);
    expect(withSettingValue(RUN_OF_SHOW_SETTINGS_FALLBACK, RUN_OF_SHOW_ARTIST_ACCESS_KEY, false).artistAccess).toBe(false);
  });
});

describe('normalizeStartingColumns', () => {
  const cols = [{ key: 'audio', label: 'Sound', width: 160, visible: true }];

  it('legacy array setting loads with empty builtin', () => {
    expect(normalizeStartingColumns(cols)).toEqual({ columns: cols, builtin: {} });
    expect(normalizeStartingColumns([])).toEqual({ columns: [], builtin: {} });
  });

  it('object setting round trips', () => {
    const builtin = { title: { label: 'Act' }, artists: { visible: false } };
    const value = startingColumnsValue(cols, builtin);
    expect(value).toEqual({ columns: cols, builtin });
    expect(normalizeStartingColumns(value)).toEqual({ columns: cols, builtin });
  });

  it('reads a missing columns key as the default columns', () => {
    expect(normalizeStartingColumns({ builtin: { time: { visible: false } } })).toEqual({
      columns: null,
      builtin: { time: { visible: false } },
    });
    expect(startingColumnsValue(null, { time: { visible: false } })).toEqual({ builtin: { time: { visible: false } } });
  });

  it('answers the defaults for nothing stored or a bad shape, and drops widths and bad entries', () => {
    expect(normalizeStartingColumns(undefined)).toEqual({ columns: null, builtin: {} });
    expect(normalizeStartingColumns('nope')).toEqual({ columns: null, builtin: {} });
    expect(
      normalizeStartingColumns({ columns: 'x', builtin: { title: { label: ' Act ', width: 200 }, bogus: { label: 'B' } } }),
    ).toEqual({ columns: null, builtin: { title: { label: 'Act' } } });
  });
});

describe('builtinDraft and builtinValue', () => {
  it('fills every built-in, empty name and shown by default', () => {
    expect(builtinDraft({ title: { label: 'Act' }, artists: { visible: false } })).toEqual({
      time: { label: '', visible: true },
      duration: { label: '', visible: true },
      title: { label: 'Act', visible: true },
      artists: { label: '', visible: false },
    });
  });

  it('empty name saves no label', () => {
    const draft = builtinDraft({ title: { label: 'Act' } });
    draft.title.label = '   ';
    expect(builtinValue(draft)).toEqual({});
  });

  it('hidden built-in saved as visible false, names trimmed', () => {
    const draft = builtinDraft({});
    draft.time.visible = false;
    draft.duration.label = '  Dauer ';
    expect(builtinValue(draft)).toEqual({ time: { visible: false }, duration: { label: 'Dauer' } });
  });
});

describe('hasVisibleStartingColumn', () => {
  const hidden = { key: 'a', label: 'A', width: 160, visible: false };
  const shown = { ...hidden, visible: true };
  const allHidden = { time: { visible: false }, duration: { visible: false }, title: { visible: false } };

  it('mirrors run_of_show_has_visible_column: Artists never counts', () => {
    expect(hasVisibleStartingColumn([hidden], allHidden)).toBe(false);
    expect(hasVisibleStartingColumn([], allHidden)).toBe(false);
    expect(hasVisibleStartingColumn([shown], allHidden)).toBe(true);
    expect(hasVisibleStartingColumn([hidden], { ...allHidden, title: {} })).toBe(true);
    expect(hasVisibleStartingColumn([], {})).toBe(true);
  });

  it('counts the default columns as visible when none are set', () => {
    expect(hasVisibleStartingColumn(null, allHidden)).toBe(true);
  });
});

describe('startingColumnsDraftError', () => {
  const col = { key: 'a', label: 'A', width: 160, visible: false };

  it('refuses a draft where nothing but Artists is shown', () => {
    const draft = builtinDraft({});
    draft.time.visible = false;
    draft.duration.visible = false;
    expect(startingColumnsDraftError([col], draft)).toBeNull();
    draft.title.visible = false;
    expect(startingColumnsDraftError([col], draft)).toBe('lastVisible');
  });

  it('checks department columns first and a built-in name length', () => {
    const draft = builtinDraft({});
    expect(startingColumnsDraftError([{ ...col, label: ' ' }], draft)).toBe('blank');
    draft.title.label = 'x'.repeat(101);
    expect(startingColumnsDraftError([col], draft)).toBe('tooLong');
  });
});

describe('withSettingValue for starting columns', () => {
  it('reads both shapes into columns and builtin', () => {
    const cols = [{ key: 'a', label: 'A', width: 160, visible: true }];
    expect(withSettingValue(RUN_OF_SHOW_SETTINGS_FALLBACK, RUN_OF_SHOW_COLUMNS_KEY, cols)).toMatchObject({
      columns: cols,
      builtin: {},
    });
    expect(
      withSettingValue(RUN_OF_SHOW_SETTINGS_FALLBACK, RUN_OF_SHOW_COLUMNS_KEY, { builtin: { title: { label: 'Act' } } }),
    ).toMatchObject({ columns: null, builtin: { title: { label: 'Act' } } });
  });
});
