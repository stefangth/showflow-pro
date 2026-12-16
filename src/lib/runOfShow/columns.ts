import type { RunOfShowSheet } from '@/types';
import { RUN_OF_SHOW_LIMITS } from './limits';
import { clampColumnWidth } from './viewModel';

/**
 * The one column model of a run of show, used by every surface (editor grid, read table,
 * PDF, CSV, settings). Built-in columns (Time, Length, Title, Artists) and department
 * columns share one display order. Shapes: 20261216 A1 migration (`builtin_columns`,
 * `column_order` on run_of_show_sheets); the SQL twin of `effectiveOrder` and `moveKey`
 * is `move_run_of_show_column`.
 */

export const BUILTIN_COLUMN_KEYS = ['time', 'duration', 'title', 'artists'] as const;
export type BuiltinColumnKey = (typeof BUILTIN_COLUMN_KEYS)[number];

export interface BuiltinColumnSetting {
  label?: string;
  width?: number;
  visible?: boolean;
}
export type RunOfShowBuiltinColumns = Partial<Record<BuiltinColumnKey, BuiltinColumnSetting>>;

export const BUILTIN_DEFAULT_WIDTH: Record<BuiltinColumnKey, number> = {
  time: 80,
  duration: 96,
  title: 288,
  artists: 192,
};

/** Localized default names, from `runOfShow:columns.*` (see useBuiltinColumnLabels). */
export type BuiltinLabels = Record<BuiltinColumnKey, string>;

export type DisplayColumnKind = BuiltinColumnKey | 'cell';

export interface DisplayColumn {
  /** Built-in key or department key. */
  key: string;
  kind: DisplayColumnKind;
  /** The typed label, or the localized default. */
  label: string;
  /** Built-ins only, for "Reset to default name". */
  defaultLabel: string | null;
  /** True for a built-in with a typed name. Always false for a department column. */
  customLabel: boolean;
  /** Pixels, clamped. */
  width: number;
  visible: boolean;
}

type SheetColumns = Pick<RunOfShowSheet, 'columns' | 'builtin_columns' | 'column_order'>;

/** Mirrors the database shape check: 80 to 480 px. */
const MIN_BUILTIN_WIDTH = 80;
const MAX_BUILTIN_WIDTH = 480;
/** Mirrors run_of_show_column_order_valid: 1 to 64 characters. */
const MAX_ORDER_KEY_CHARS = 64;

const BUILTIN_SET: ReadonlySet<string> = new Set(BUILTIN_COLUMN_KEYS);

export function isBuiltinKey(key: string): key is BuiltinColumnKey {
  return BUILTIN_SET.has(key);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** The stored map with bad keys and bad fields dropped. Labels come back trimmed. */
export function normalizeBuiltinColumns(raw: unknown): RunOfShowBuiltinColumns {
  if (!isPlainObject(raw)) return {};
  const out: RunOfShowBuiltinColumns = {};
  for (const key of BUILTIN_COLUMN_KEYS) {
    const entry = raw[key];
    if (!isPlainObject(entry)) continue;
    const setting: BuiltinColumnSetting = {};
    if (typeof entry.label === 'string') {
      const label = entry.label.trim();
      if (label.length >= 1 && label.length <= RUN_OF_SHOW_LIMITS.columnLabelChars) setting.label = label;
    }
    if (
      typeof entry.width === 'number' &&
      Number.isFinite(entry.width) &&
      entry.width >= MIN_BUILTIN_WIDTH &&
      entry.width <= MAX_BUILTIN_WIDTH
    ) {
      setting.width = entry.width;
    }
    if (typeof entry.visible === 'boolean') setting.visible = entry.visible;
    if (Object.keys(setting).length > 0) out[key] = setting;
  }
  return out;
}

/** Department keys in array order, without duplicates or keys that collide with a built-in. */
function departmentKeysOf(columns: unknown): string[] {
  if (!Array.isArray(columns)) return [];
  const out: string[] = [];
  for (const c of columns) {
    if (!isPlainObject(c) || typeof c.key !== 'string') continue;
    if (isBuiltinKey(c.key) || out.includes(c.key)) continue;
    out.push(c.key);
  }
  return out;
}

/**
 * Every key in display order: stored keys first (unknown dropped, duplicates once); a missing
 * built-in goes in front of the first placed key that follows it in the default order; missing
 * department keys are appended in array order. Empty or bad input gives the default order.
 */
export function effectiveOrder(columnOrder: unknown, departmentKeys: string[]): string[] {
  const departments = departmentKeys.filter((k, i) => !isBuiltinKey(k) && departmentKeys.indexOf(k) === i);
  const known = new Set<string>([...BUILTIN_COLUMN_KEYS, ...departments]);
  const defaultOrder = [...BUILTIN_COLUMN_KEYS, ...departments];

  const order: string[] = [];
  if (Array.isArray(columnOrder)) {
    for (const key of columnOrder) {
      if (typeof key !== 'string' || key.length > MAX_ORDER_KEY_CHARS) continue;
      if (!known.has(key) || order.includes(key)) continue;
      order.push(key);
    }
  }

  BUILTIN_COLUMN_KEYS.forEach((key, i) => {
    if (order.includes(key)) return;
    const successor = defaultOrder.slice(i + 1).find((k) => order.includes(k));
    if (successor === undefined) order.push(key);
    else order.splice(order.indexOf(successor), 0, key);
  });

  for (const key of departments) {
    if (!order.includes(key)) order.push(key);
  }
  return order;
}

/** All columns in order, hidden ones included (menus, settings). Artists is left out when !showArtists. */
export function allColumns(sheet: SheetColumns, labels: BuiltinLabels, showArtists: boolean): DisplayColumn[] {
  const departments = Array.isArray(sheet.columns) ? sheet.columns : [];
  const byKey = new Map(departments.filter((c) => !isBuiltinKey(c.key)).map((c) => [c.key, c] as const));
  const builtin = normalizeBuiltinColumns(sheet.builtin_columns);
  const order = effectiveOrder(sheet.column_order, departmentKeysOf(departments));

  const out: DisplayColumn[] = [];
  for (const key of order) {
    if (isBuiltinKey(key)) {
      if (key === 'artists' && !showArtists) continue;
      const setting = builtin[key] ?? {};
      out.push({
        key,
        kind: key,
        label: setting.label ?? labels[key],
        defaultLabel: labels[key],
        customLabel: setting.label !== undefined,
        width: clampColumnWidth(setting.width ?? BUILTIN_DEFAULT_WIDTH[key]),
        visible: setting.visible ?? true,
      });
      continue;
    }
    const column = byKey.get(key);
    if (!column) continue;
    out.push({
      key,
      kind: 'cell',
      label: column.label,
      defaultLabel: null,
      customLabel: false,
      width: clampColumnWidth(column.width),
      visible: column.visible,
    });
  }
  return out;
}

/** The visible ones: what every surface renders. */
export function resolveColumns(sheet: SheetColumns, labels: BuiltinLabels, showArtists: boolean): DisplayColumn[] {
  return allColumns(sheet, labels, showArtists).filter((c) => c.visible);
}

/** False for the last visible column that is not Artists (mirrors run_of_show_has_visible_column). */
export function canHide(all: DisplayColumn[], key: string): boolean {
  if (key === 'artists') return true;
  const target = all.find((c) => c.key === key);
  if (!target || !target.visible) return true;
  return all.some((c) => c.key !== key && c.key !== 'artists' && c.visible);
}

/**
 * The TS twin of move_run_of_show_column (pinned by the same cases): swaps `key` with the
 * nearest visible neighbour in `dir` and returns the full key order. Hidden columns in
 * between stay put. Unchanged at either end or for an unknown key; compare with the input
 * order to disable Move at the ends.
 */
export function moveKey(all: DisplayColumn[], key: string, dir: -1 | 1): string[] {
  const order = all.map((c) => c.key);
  const from = order.indexOf(key);
  if (from < 0) return order;
  let to = from + dir;
  while (to >= 0 && to < all.length && !all[to].visible) to += dir;
  if (to < 0 || to >= all.length) return order;
  [order[from], order[to]] = [order[to], order[from]];
  return order;
}
