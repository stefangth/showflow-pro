import type { RunOfShowColumn } from '@/types';
import {
  BUILTIN_COLUMN_KEYS,
  normalizeBuiltinColumns,
  type BuiltinColumnKey,
  type BuiltinColumnSetting,
  type RunOfShowBuiltinColumns,
} from './columns';
import { RUN_OF_SHOW_LIMITS } from './limits';
import type { ShareExpiryOption } from './publicView';

/**
 * Org settings of the run of show module (Settings > Modules > Run of show). Stored in
 * `app_settings`; the database guard (`run_of_show_setting_invalid`) refuses bad shapes, and
 * every reader here still falls back to the defaults on a value it cannot use.
 */

/**
 * Starting columns for sheets created after the change. Legacy value: a jsonb array of 0 to 12
 * department columns. Settings now writes `{ columns?, builtin }` (see normalizeStartingColumns);
 * both shapes are accepted by validate_run_of_show_setting and ensure_run_of_show_sheet
 * (20261216200000_run_of_show_builtin_columns.sql).
 */
export const RUN_OF_SHOW_COLUMNS_KEY = 'run_of_show_columns';
/** `{ item_seconds, share_expiry }`: defaults an editor can still override. */
export const RUN_OF_SHOW_DEFAULTS_KEY = 'run_of_show_defaults';
/** jsonb boolean, default true. Admin only. Turning it off revokes every live link. */
export const RUN_OF_SHOW_SHARE_LINKS_KEY = 'run_of_show_share_links';
/** jsonb boolean, default true. Admin only. Off hides the sheet from booked artists. */
export const RUN_OF_SHOW_ARTIST_ACCESS_KEY = 'run_of_show_artist_access';

export const RUN_OF_SHOW_SETTING_KEYS = [
  RUN_OF_SHOW_COLUMNS_KEY,
  RUN_OF_SHOW_DEFAULTS_KEY,
  RUN_OF_SHOW_SHARE_LINKS_KEY,
  RUN_OF_SHOW_ARTIST_ACCESS_KEY,
] as const;

export type RunOfShowSettingKey = (typeof RUN_OF_SHOW_SETTING_KEYS)[number];

export const SHARE_EXPIRY_OPTIONS: readonly ShareExpiryOption[] = ['day_after', 'week_after', 'show_day'];

export interface RunOfShowDefaults {
  /** Length of a new item row, in seconds (0 to 24 hours). */
  itemSeconds: number;
  /** Default "Links end" choice in the share dialog. */
  shareExpiry: ShareExpiryOption;
}

/** The stored shape of `run_of_show_defaults`. */
export interface RunOfShowDefaultsValue {
  item_seconds: number;
  share_expiry: ShareExpiryOption;
}

export interface RunOfShowSettings {
  /** The org's starting department columns, or null when none are set (new sheets get the defaults). */
  columns: RunOfShowColumn[] | null;
  /** Names and shown or hidden of the built-in columns on new sheets. Never a width. */
  builtin: RunOfShowBuiltinColumns;
  defaults: RunOfShowDefaults;
  shareLinks: boolean;
  artistAccess: boolean;
}

export const RUN_OF_SHOW_DEFAULTS_FALLBACK: RunOfShowDefaults = {
  itemSeconds: RUN_OF_SHOW_LIMITS.defaultItemSeconds,
  shareExpiry: 'day_after',
};

export const RUN_OF_SHOW_SETTINGS_FALLBACK: RunOfShowSettings = {
  columns: null,
  builtin: {},
  defaults: RUN_OF_SHOW_DEFAULTS_FALLBACK,
  shareLinks: true,
  artistAccess: true,
};

const COLUMN_WIDTH = 160;

/** Mirrors the defaults in ensure_run_of_show_sheet (20261215154053_run_of_show_editor.sql). */
export const DEFAULT_DEPARTMENT_COLUMNS: Readonly<Record<'en' | 'de', readonly RunOfShowColumn[]>> = {
  en: [
    { key: 'audio', label: 'Audio', width: COLUMN_WIDTH, visible: true },
    { key: 'light', label: 'Light', width: COLUMN_WIDTH, visible: true },
    { key: 'video', label: 'Video', width: COLUMN_WIDTH, visible: true },
    { key: 'notes', label: 'Notes', width: COLUMN_WIDTH, visible: true },
  ],
  de: [
    { key: 'audio', label: 'Ton', width: COLUMN_WIDTH, visible: true },
    { key: 'light', label: 'Licht', width: COLUMN_WIDTH, visible: true },
    { key: 'video', label: 'Video', width: COLUMN_WIDTH, visible: true },
    { key: 'notes', label: 'Notizen', width: COLUMN_WIDTH, visible: true },
  ],
};

/** The department columns a new sheet gets when the org has set none, as a fresh copy. */
export function defaultDepartmentColumns(lang: 'en' | 'de'): RunOfShowColumn[] {
  return DEFAULT_DEPARTMENT_COLUMNS[lang].map((c) => ({ ...c }));
}

function isColumn(value: unknown): value is RunOfShowColumn {
  if (value === null || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.key === 'string' &&
    c.key.length >= 1 &&
    c.key.length <= 64 &&
    typeof c.label === 'string' &&
    c.label.trim().length >= 1 &&
    c.label.length <= RUN_OF_SHOW_LIMITS.columnLabelChars &&
    typeof c.width === 'number' &&
    typeof c.visible === 'boolean'
  );
}

/** A stored `run_of_show_columns` value, or null when it is absent or not usable. */
export function normalizeColumns(value: unknown): RunOfShowColumn[] | null {
  if (!Array.isArray(value) || value.length > RUN_OF_SHOW_LIMITS.columns) return null;
  if (!value.every(isColumn)) return null;
  const keys = new Set(value.map((c) => c.key));
  if (keys.size !== value.length) return null;
  return value.map((c) => ({ key: c.key, label: c.label, width: c.width, visible: c.visible }));
}

/** The object shape Settings writes to `run_of_show_columns`. A missing `columns` means the defaults. */
export interface StartingColumnsValue {
  columns?: RunOfShowColumn[];
  builtin: RunOfShowBuiltinColumns;
}

export interface StartingColumns {
  columns: RunOfShowColumn[] | null;
  builtin: RunOfShowBuiltinColumns;
}

/** Settings never carry a width (the guard refuses one), so it is dropped on read. */
function withoutWidths(builtin: RunOfShowBuiltinColumns): RunOfShowBuiltinColumns {
  const out: RunOfShowBuiltinColumns = {};
  for (const key of BUILTIN_COLUMN_KEYS) {
    const entry = builtin[key];
    if (!entry) continue;
    const next: BuiltinColumnSetting = {};
    if (entry.label !== undefined) next.label = entry.label;
    if (entry.visible !== undefined) next.visible = entry.visible;
    if (Object.keys(next).length > 0) out[key] = next;
  }
  return out;
}

/**
 * A stored `run_of_show_columns` value in either shape: the legacy array (department columns,
 * no built-in settings) or `{ columns?, builtin? }`. Like ensure_run_of_show_sheet, a missing or
 * unusable `columns` means the default columns, and bad built-in entries are dropped.
 */
export function normalizeStartingColumns(value: unknown): StartingColumns {
  if (Array.isArray(value)) return { columns: normalizeColumns(value), builtin: {} };
  if (value === null || typeof value !== 'object') return { columns: null, builtin: {} };
  const v = value as Record<string, unknown>;
  return {
    columns: normalizeColumns(v.columns),
    builtin: withoutWidths(normalizeBuiltinColumns(v.builtin)),
  };
}

/** The value Settings saves: always the object shape; `columns` left out while the defaults apply. */
export function startingColumnsValue(
  columns: RunOfShowColumn[] | null,
  builtin: RunOfShowBuiltinColumns,
): StartingColumnsValue {
  return columns === null ? { builtin } : { columns, builtin };
}

/** One built-in row of the settings card: an empty name means the localized default. */
export interface BuiltinDraft {
  label: string;
  visible: boolean;
}
export type BuiltinDraftMap = Record<BuiltinColumnKey, BuiltinDraft>;

/** Every built-in as a card row, from the stored settings. */
export function builtinDraft(builtin: RunOfShowBuiltinColumns): BuiltinDraftMap {
  const entry = (key: BuiltinColumnKey): BuiltinDraft => ({
    label: builtin[key]?.label ?? '',
    visible: builtin[key]?.visible ?? true,
  });
  return { time: entry('time'), duration: entry('duration'), title: entry('title'), artists: entry('artists') };
}

/** The stored map for a draft: a trimmed name only when one is typed, `visible` only when hidden. */
export function builtinValue(draft: BuiltinDraftMap): RunOfShowBuiltinColumns {
  const out: RunOfShowBuiltinColumns = {};
  for (const key of BUILTIN_COLUMN_KEYS) {
    const next: BuiltinColumnSetting = {};
    const label = draft[key].label.trim();
    if (label.length > 0) next.label = label;
    if (!draft[key].visible) next.visible = false;
    if (Object.keys(next).length > 0) out[key] = next;
  }
  return out;
}

/**
 * Mirrors run_of_show_has_visible_column: a shown department column, or a shown Time, Length or
 * Title. Artists never counts. Null columns are the defaults, which are all shown.
 */
export function hasVisibleStartingColumn(
  columns: readonly RunOfShowColumn[] | null,
  builtin: RunOfShowBuiltinColumns,
): boolean {
  if (columns === null || columns.some((c) => c.visible)) return true;
  return (['time', 'duration', 'title'] as const).some((key) => builtin[key]?.visible !== false);
}

function isShareExpiry(value: unknown): value is ShareExpiryOption {
  return typeof value === 'string' && (SHARE_EXPIRY_OPTIONS as readonly string[]).includes(value);
}

/** A stored `run_of_show_defaults` value; each bad or missing field falls back on its own. */
export function normalizeDefaults(value: unknown): RunOfShowDefaults {
  const v = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const seconds = v.item_seconds;
  const itemSeconds =
    typeof seconds === 'number' &&
    Number.isInteger(seconds) &&
    seconds >= 0 &&
    seconds <= RUN_OF_SHOW_LIMITS.maxDurationSeconds
      ? seconds
      : RUN_OF_SHOW_DEFAULTS_FALLBACK.itemSeconds;
  return {
    itemSeconds,
    shareExpiry: isShareExpiry(v.share_expiry) ? v.share_expiry : RUN_OF_SHOW_DEFAULTS_FALLBACK.shareExpiry,
  };
}

/** The stored shape of the defaults. */
export function defaultsValue(defaults: RunOfShowDefaults): RunOfShowDefaultsValue {
  return { item_seconds: defaults.itemSeconds, share_expiry: defaults.shareExpiry };
}

/** The two switches are on unless a jsonb `false` is stored (same as the SQL helpers). */
export function normalizeSwitch(value: unknown): boolean {
  return value !== false;
}

const KEY_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * A key for a column added in Settings: `col_` plus eight random lowercase letters or digits,
 * the rule add_run_of_show_column uses in the editor. Never one already in `existing`.
 */
export function newColumnKey(existing: readonly string[], random: () => number = Math.random): string {
  const taken = new Set(existing);
  for (;;) {
    let key = 'col_';
    for (let i = 0; i < 8; i++) key += KEY_CHARS[Math.floor(random() * KEY_CHARS.length) % KEY_CHARS.length];
    if (!taken.has(key)) return key;
  }
}

export type ColumnsDraftError = 'blank' | 'tooLong' | 'tooMany';
export type StartingColumnsDraftError = ColumnsDraftError | 'lastVisible';

/** The first reason a draft column list cannot be saved, or null when it can. */
export function columnsDraftError(columns: readonly RunOfShowColumn[]): ColumnsDraftError | null {
  if (columns.length > RUN_OF_SHOW_LIMITS.columns) return 'tooMany';
  if (columns.some((c) => c.label.trim().length === 0)) return 'blank';
  if (columns.some((c) => c.label.length > RUN_OF_SHOW_LIMITS.columnLabelChars)) return 'tooLong';
  return null;
}

/** The first reason the starting columns card cannot save, or null when it can. */
export function startingColumnsDraftError(
  columns: readonly RunOfShowColumn[] | null,
  builtin: BuiltinDraftMap,
): StartingColumnsDraftError | null {
  const departments = columns === null ? null : columnsDraftError(columns);
  if (departments) return departments;
  if (BUILTIN_COLUMN_KEYS.some((key) => builtin[key].label.trim().length > RUN_OF_SHOW_LIMITS.columnLabelChars)) {
    return 'tooLong';
  }
  if (!hasVisibleStartingColumn(columns, builtinValue(builtin))) return 'lastVisible';
  return null;
}

/** Keys inside the `settingsRunOfShow` i18n namespace for a failed save. */
export type RunOfShowSettingsErrorKey =
  | 'errors.invalid'
  | 'errors.forbidden'
  | 'errors.sampleReadOnly'
  | 'errors.generic';

function errorField(error: unknown, name: 'message' | 'code'): string {
  if (error === null || typeof error !== 'object') return '';
  const value = (error as Record<string, unknown>)[name];
  return typeof value === 'string' ? value : '';
}

/** Maps a failed settings write (guard trigger, RLS, RPC) to a `settingsRunOfShow` key. */
export function runOfShowSettingsErrorKey(error: unknown): RunOfShowSettingsErrorKey {
  const message = errorField(error, 'message');
  if (message.includes('run_of_show_setting_invalid')) return 'errors.invalid';
  if (message.includes('sample_read_only')) return 'errors.sampleReadOnly';
  if (
    message.includes('run_of_show_forbidden') ||
    message.includes('row-level security') ||
    errorField(error, 'code') === '42501'
  ) {
    return 'errors.forbidden';
  }
  return 'errors.generic';
}

/**
 * `settings` with one stored value applied, normalized like a fresh read. The save hook writes
 * this into the cache before the request goes out, so a second card that spreads the defaults
 * right after a first save builds on the new value instead of the one it rendered with.
 */
export function withSettingValue(
  settings: RunOfShowSettings,
  key: RunOfShowSettingKey,
  value: unknown,
): RunOfShowSettings {
  switch (key) {
    case RUN_OF_SHOW_COLUMNS_KEY:
      return { ...settings, ...normalizeStartingColumns(value) };
    case RUN_OF_SHOW_DEFAULTS_KEY:
      return { ...settings, defaults: normalizeDefaults(value) };
    case RUN_OF_SHOW_SHARE_LINKS_KEY:
      return { ...settings, shareLinks: normalizeSwitch(value) };
    case RUN_OF_SHOW_ARTIST_ACCESS_KEY:
      return { ...settings, artistAccess: normalizeSwitch(value) };
  }
}
