import type { DisplayColumn } from './columns';

/**
 * The per-link column choice of a run of show share link (A2). Pure: used by the Share dialog,
 * the Columns dialog and the list rows. `all` is `allColumns(sheet, labels, true)`.
 * The server twin is `normalizeLinkColumns` in supabase/functions/_shared/shareLinks.ts:
 * Title is always on, Artists never, keys hidden on the sheet stay in the list so they come
 * back when the sheet shows them again.
 */

export type LinkColumnState = 'on' | 'off' | 'locked_on' | 'locked_off' | 'hidden_on_sheet';

export interface LinkColumnRow {
  key: string;
  label: string;
  state: LinkColumnState;
  chosen: boolean;
}

const TITLE = 'title';
const ARTISTS = 'artists';

function isChosen(key: string, chosen: string[]): boolean {
  if (key === ARTISTS) return false;
  return key === TITLE || chosen.includes(key);
}

/** One row per column, in sheet order. Artists is locked off, then hidden on the sheet, then Title locked on. */
export function linkColumnRows(all: DisplayColumn[], chosen: string[]): LinkColumnRow[] {
  return all.map((c) => {
    let state: LinkColumnState;
    if (c.key === ARTISTS) state = 'locked_off';
    else if (!c.visible) state = 'hidden_on_sheet';
    else if (c.key === TITLE) state = 'locked_on';
    else state = chosen.includes(c.key) ? 'on' : 'off';
    return { key: c.key, label: c.label, state, chosen: isChosen(c.key, chosen) };
  });
}

/** Every column visible on the sheet except Artists, plus Title always, in sheet order. */
export function defaultLinkChoice(all: DisplayColumn[]): string[] {
  return all.filter((c) => c.key !== ARTISTS && (c.visible || c.key === TITLE)).map((c) => c.key);
}

/**
 * `total`: columns visible on the sheet except Artists. `shown`: those the link shows
 * (Title counted when the sheet shows it).
 */
export function linkColumnCount(all: DisplayColumn[], chosen: string[]): { shown: number; total: number } {
  const visible = all.filter((c) => c.visible && c.key !== ARTISTS);
  return { shown: visible.filter((c) => isChosen(c.key, chosen)).length, total: visible.length };
}

/** A new list with `key` switched. Title cannot go off, Artists cannot go on; other keys are kept. */
export function toggleLinkColumn(chosen: string[], key: string, on: boolean): string[] {
  const next = chosen.filter((k) => k !== ARTISTS);
  if (!next.includes(TITLE)) next.unshift(TITLE);
  if (key === TITLE || key === ARTISTS) return next;
  if (on) return next.includes(key) ? next : [...next, key];
  return next.filter((k) => k !== key);
}
