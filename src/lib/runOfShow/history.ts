import type { RunOfShowColumn } from '@/types';
import type { RunOfShowVersion, RunOfShowVersionSummary } from '@/data/runOfShow';
import { getViewerFormat } from '@/lib/dates';
import { intlLocale } from '@/lib/formats';

export interface VersionDayGroup {
  dayLabel: 'today' | 'yesterday' | string;
  items: RunOfShowVersion[];
}

function dayStart(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Entries grouped by the browser's local day of their last edit (the time each entry shows), in the order given (newest first). */
export function groupVersionsByDay(versions: RunOfShowVersion[], now: Date, lang: string): VersionDayGroup[] {
  const today = dayStart(now);
  const yesterday = dayStart(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const fmt = new Intl.DateTimeFormat(intlLocale(lang, getViewerFormat()), { weekday: 'long', day: 'numeric', month: 'long' });
  const groups: VersionDayGroup[] = [];
  const index = new Map<number, VersionDayGroup>();
  for (const v of versions) {
    const created = new Date(v.lastEditAt);
    const day = dayStart(created);
    let group = index.get(day);
    if (!group) {
      const dayLabel = day === today ? 'today' : day === yesterday ? 'yesterday' : fmt.format(created);
      group = { dayLabel, items: [] };
      index.set(day, group);
      groups.push(group);
    }
    group.items.push(v);
  }
  return groups;
}

export interface SummaryClause {
  /** A key inside the runOfShow namespace. */
  key: string;
  values: Record<string, string | number>;
}

/**
 * The biggest changes of an entry, at most two, biggest count first (ties keep a fixed order).
 * Cell counts are per column, labelled with the column's current label.
 */
export function summaryClauses(
  summary: RunOfShowVersionSummary | null | undefined,
  columns: Pick<RunOfShowColumn, 'key' | 'label'>[],
): SummaryClause[] {
  if (!summary) return [];
  const all: (SummaryClause & { count: number })[] = [];
  const push = (key: string, count: number | undefined, values: Record<string, string | number> = {}) => {
    if (typeof count === 'number' && count > 0) {
      all.push({ key: `history.summary.${key}`, values: { count, ...values }, count });
    }
  };
  push('rowsAdded', summary.rows_added);
  push('rowsRemoved', summary.rows_removed);
  const movedTitle = summary.moved?.[0];
  if (movedTitle) push('rowsMovedTitle', summary.rows_moved, { title: movedTitle });
  else push('rowsMoved', summary.rows_moved);
  push('lengths', summary.lengths);
  push('titles', summary.titles);
  push('kinds', summary.kinds);
  push('timed', summary.timed);
  push('artists', summary.artists);
  for (const [key, count] of Object.entries(summary.cells ?? {})) {
    push('cells', count, { column: columns.find((c) => c.key === key)?.label ?? key });
  }
  push('columnsAdded', summary.columns_added);
  push('columnsRemoved', summary.columns_removed);
  const renamedCount = summary.columns_renamed ?? summary.renamed?.length ?? 0;
  const label = summary.renamed?.[0];
  if (renamedCount === 1 && label) push('renamed', 1, { label });
  else push('columnsRenamed', renamedCount);
  push('columnsHidden', summary.columns_hidden);
  push('columnsShown', summary.columns_shown);
  push('columnsMoved', summary.columns_moved);
  return all
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.count - a.c.count || a.i - b.i)
    .slice(0, 2)
    .map(({ c: { key, values } }) => ({ key, values }));
}

const REASONS = ['before_copy', 'before_clear', 'before_restore', 'before_live', 'before_template', 'before_import'];

/** The `history.reason.*` key (inside runOfShow) for a checkpoint's machine reason. */
export function checkpointReasonKey(reason: string | null | undefined): string {
  return REASONS.includes(reason ?? '')
    ? `history.reason.${(reason as string).replace(/_(\w)/g, (_, c: string) => c.toUpperCase())}`
    : 'history.reason.other';
}

/**
 * When the state an entry restores was current: a session's last edit (its "after" state),
 * otherwise the moment the checkpoint or named version was taken. Mirrors meta.at in
 * restore_run_of_show_version.
 */
export function versionTime(v: Pick<RunOfShowVersion, 'kind' | 'createdAt' | 'lastEditAt'>): string {
  return v.kind === 'session' ? v.lastEditAt : v.createdAt;
}

/** Up to two initials from a display name, or an empty string. */
export function nameInitials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}
