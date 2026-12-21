import { Fragment, useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RunOfShowArtistChips } from './RunOfShowArtistChips';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import { formatDuration } from '@/lib/runOfShow/timing';
import { formatWallClock } from '@/lib/dates';
import { notTimedHostKey, type RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';
import { pinnedLefts } from '@/lib/runOfShow/pinnedColumns';
import { PIN_CELL, PIN_EDGE } from './gridLayout';
import type { FollowRowProps } from './follow/followTiming';

export type { FollowRowProps };

type Props = {
  view: { rows: RunOfShowViewRow[] };
  /**
   * The visible columns in display order with their labels (resolveColumns, or the share
   * page's snapshot columns). The compact date tab passes the built-ins only.
   */
  columns: DisplayColumn[];
  /** Apply each column's saved width (the public page, where the table scrolls sideways). */
  useColumnWidths?: boolean;
  /**
   * Follow view marks: done rows muted on a well tint with their planned length (never an
   * actual time, Decision 4). The current row is filled by its progress with its countdown as
   * the length, or with `currentStyle: 'highlight'` tinted full width with its planned length.
   */
  follow?: FollowRowProps;
  /** Hands each row's element to the caller (useFollowScroll). */
  rowRef?: (id: string) => (el: HTMLElement | null) => void;
  /** Hide the column header row from view (kept for screen readers): the follow tab window. */
  hideHeader?: boolean;
  /** The viewer's own rows (a booked artist): marked with an accent edge on the left. */
  mineIds?: ReadonlySet<string>;
};

type FollowMark = 'done' | 'current' | undefined;

/** The row's follow mark: only done and current change how a row looks. */
function followMark(follow: FollowRowProps | undefined, id: string): FollowMark {
  const status = follow?.statuses.get(id);
  return status === 'done' || status === 'current' ? status : undefined;
}

/** How the current row looks: the full-width highlight, or the progress fill with its countdown. */
function currentLook(follow: FollowRowProps | undefined, mark: FollowMark): { highlight: boolean; countdown: number | null } {
  if (mark !== 'current' || !follow) return { highlight: false, countdown: null };
  if (follow.currentStyle === 'highlight') return { highlight: true, countdown: null };
  return { highlight: false, countdown: follow.currentRemaining };
}

/** The current row's countdown, or +m:ss in the risk tone once over time. */
function Countdown({ seconds }: { seconds: number }) {
  const over = seconds < 0;
  return (
    <Metric size="body" className={cn('font-semibold', over && TONES.risk.fg)}>
      {over ? `+${formatDuration(-seconds)}` : formatDuration(seconds)}
    </Metric>
  );
}

/** The current row's progress, behind its content (the row isolates its own stacking). */
function FollowFill({ progress }: { progress: number }) {
  return (
    <span
      aria-hidden="true"
      data-follow-fill=""
      className="pointer-events-none absolute inset-y-0 left-0 -z-10 bg-accent-tint"
      style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }}
    />
  );
}

/** "Not timed" under a cell of an item left out of timing. */
function NotTimedPill() {
  const { t } = useTranslation('runOfShow');
  return (
    <div className="pt-1">
      <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>
    </div>
  );
}

/** The start time: the clock time with an anchor, else the offset. Dimmed when left out of timing. */
function StartValue({ row }: { row: RunOfShowViewRow }) {
  return (
    <Metric size="body" className={cn(!row.timed && 'text-muted-foreground')}>
      {row.startClock !== null ? formatWallClock(row.startClock) : formatDuration(row.offsetSeconds)}
    </Metric>
  );
}

/** The length, struck through when left out of timing. Nothing without a length. */
function LengthValue({ row }: { row: RunOfShowViewRow }) {
  if (row.durationSeconds === null) return null;
  return (
    <Metric size="body" className={cn(!row.timed && 'text-muted-foreground line-through')}>
      {formatDuration(row.durationSeconds)}
    </Metric>
  );
}

/** One item row's value in one column, or null when it has none. */
function columnValue(row: RunOfShowViewRow, col: DisplayColumn, countdown: number | null = null): ReactNode {
  switch (col.kind) {
    case 'time':
      return <StartValue row={row} />;
    case 'duration':
      return countdown !== null ? <Countdown seconds={countdown} /> : <LengthValue row={row} />;
    case 'title':
      return row.title === '' ? null : row.title;
    case 'artists':
      return row.artists.length === 0 ? null : <RunOfShowArtistChips artists={row.artists} />;
    case 'cell': {
      const value = row.cells[col.key] ?? '';
      return value === '' ? null : value;
    }
  }
}

/**
 * The left offset of each pinned header cell: the measured widths of the pinned cells before it,
 * since a table spreads spare width over its columns and the saved widths are only a floor.
 * Re-measured on every render and resize.
 */
function usePinnedLefts(count: number) {
  const cells = useRef<(HTMLElement | null)[]>([]);
  const [values, setValues] = useState<number[]>([]);
  const measure = useCallback(() => {
    let left = 0;
    const next = cells.current.slice(0, count).map((el) => {
      const at = left;
      left += el?.offsetWidth ?? 0;
      return at;
    });
    setValues((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
  }, [count]);
  // Every render: a column shown, hidden or renamed moves the offsets.
  useLayoutEffect(() => measure());
  useLayoutEffect(() => {
    const table = cells.current[0]?.closest('table');
    if (!table || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(table);
    return () => ro.disconnect();
  }, [measure]);
  return { values, ref: (i: number) => (el: HTMLElement | null) => { cells.current[i] = el; } };
}

/** A section or note band's text: kept in view while the table scrolls sideways. */
function BandText({ pinned, children }: { pinned: boolean; children: ReactNode }) {
  return pinned ? <span className="md:sticky md:left-4 md:inline-block">{children}</span> : <>{children}</>;
}

/**
 * Read-only run of show table, in the sheet's column order and labels, so the read-only mode,
 * the date tab, the share page and the editor match. Sections and notes are full-width bands
 * whatever columns are shown. Clock times when the sheet has an anchor, otherwise offsets from
 * the start. An item left out of timing keeps A0's look: clock and length dimmed, the length
 * struck through, plus a pill under the length (or the next column in line when Length is hidden).
 */
export function RunOfShowReadTable({ view, columns, useColumnWidths = false, follow, rowRef, hideHeader = false, mineIds }: Props) {
  const span = Math.max(1, columns.length);
  const markerKey = notTimedHostKey(columns);
  // Time and Title stay put while the table scrolls sideways (not in the header-less tab window).
  const pinnedKeys = hideHeader ? [] : [...pinnedLefts(columns, 0).keys()];
  const pinnedEdge = pinnedKeys[pinnedKeys.length - 1] ?? null;
  const lefts = usePinnedLefts(pinnedKeys.length);
  const pin = (key: string) => {
    const i = pinnedKeys.indexOf(key);
    return i < 0
      ? null
      : { className: cn(PIN_CELL, key === pinnedEdge && PIN_EDGE), style: { left: lefts.values[i] ?? 0 } };
  };
  // The current row's countdown fill sits in the first cell that is not pinned: a pinned cell
  // is positioned, so a fill inside it would only span that cell.
  const fillIndex = Math.max(0, columns.findIndex((c) => !pinnedKeys.includes(c.key)));

  return (
    <Table>
      <TableHeader className={cn(hideHeader && 'sr-only')}>
        <TableRow className="pin-wash-well">
          {columns.map((c) => {
            const p = pin(c.key);
            return (
              <TableHead
                key={c.key}
                ref={p ? lefts.ref(pinnedKeys.indexOf(c.key)) : undefined}
                data-pinned={p ? 'true' : undefined}
                className={p?.className}
                style={{ ...(useColumnWidths ? { width: c.width, minWidth: c.width } : {}), ...p?.style }}
              >
                {c.label}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.rows.map((row) => {
          if (row.kind === 'section') {
            return (
              <TableRow key={row.id} ref={rowRef?.(row.id)} className="bg-well-tint pin-wash-well">
                <TableCell colSpan={span} className="font-semibold text-foreground">
                  <BandText pinned={pinnedKeys.length > 0}>{row.title}</BandText>
                </TableCell>
              </TableRow>
            );
          }
          if (row.kind === 'note') {
            return (
              <TableRow key={row.id} ref={rowRef?.(row.id)}>
                <TableCell colSpan={span} className="text-muted-foreground">
                  <BandText pinned={pinnedKeys.length > 0}>{row.title}</BandText>
                </TableCell>
              </TableRow>
            );
          }
          const mark = followMark(follow, row.id);
          const { highlight, countdown } = currentLook(follow, mark);
          return (
            <TableRow
              key={row.id}
              ref={rowRef?.(row.id)}
              data-live={mark}
              data-mine={mineIds?.has(row.id) ? 'true' : undefined}
              className={cn(
                mark === 'done' && 'bg-well-tint pin-wash-well',
                mark === 'current' && (highlight ? 'bg-accent-tint' : 'relative isolate'),
                mark === 'current' && 'pin-wash-accent',
              )}
            >
              {columns.map((c, i) => (
                <TableCell
                  key={c.key}
                  data-pinned={pin(c.key) ? 'true' : undefined}
                  style={pin(c.key)?.style}
                  className={cn(
                    pin(c.key)?.className,
                    i === 0 && mineIds?.has(row.id) && 'border-l-2 border-l-primary',
                    c.kind === 'title' && 'text-foreground',
                    c.kind === 'cell' && 'whitespace-pre-wrap',
                    mark === 'done' && 'text-muted-foreground',
                    mark === 'current' && c.kind === 'title' && 'font-semibold',
                  )}
                >
                  {mark === 'current' && !highlight && i === fillIndex && <FollowFill progress={follow?.progress ?? 0} />}
                  {columnValue(row, c, countdown)}
                  {!row.timed && c.key === markerKey && <NotTimedPill />}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/**
 * The same rows for a phone: each item leads with its start time and title, then lists its
 * other columns as label and value pairs in the sheet's order (empty values left out).
 * Sections and notes stay bands, whatever columns are shown.
 */
export function RunOfShowReadList({ view, columns, follow, rowRef }: Omit<Props, 'useColumnWidths' | 'hideHeader'>) {
  const { t } = useTranslation('runOfShow');
  const time = columns.find((c) => c.kind === 'time');
  const title = columns.find((c) => c.kind === 'title');
  const details = columns.filter((c) => c.kind !== 'time' && c.kind !== 'title');

  return (
    <ul role="list" className="m-0 list-none overflow-hidden rounded-card border border-border p-0 text-control">
      {view.rows.map((row) => {
        if (row.kind === 'section') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="border-b border-border bg-well-tint px-4 py-2 font-semibold last:border-b-0">
              {row.title}
            </li>
          );
        }
        if (row.kind === 'note') {
          return (
            <li key={row.id} ref={rowRef?.(row.id)} className="border-b border-border px-4 py-2.5 text-muted-foreground last:border-b-0">
              {row.title}
            </li>
          );
        }
        const mark = followMark(follow, row.id);
        const { highlight, countdown } = currentLook(follow, mark);
        const pairs = details
          .map((c) => ({ col: c, value: columnValue(row, c, countdown) }))
          .filter((p) => p.value !== null);
        const titleText = title && row.title !== '' ? row.title : null;
        return (
          <li
            key={row.id}
            ref={rowRef?.(row.id)}
            data-live={mark}
            className={cn(
              'border-b border-border px-4 py-2.5 last:border-b-0',
              mark === 'done' && 'bg-well-tint text-muted-foreground',
              mark === 'current' && (highlight ? 'bg-accent-tint' : 'relative isolate'),
            )}
          >
            {mark === 'current' && !highlight && <FollowFill progress={follow?.progress ?? 0} />}
            {(time || titleText || !row.timed) && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                {time && (
                  <span className="text-muted-foreground">
                    <StartValue row={row} />
                  </span>
                )}
                {titleText && (
                  <span className={cn('min-w-0 font-semibold', mark !== 'done' && 'text-foreground')}>{titleText}</span>
                )}
                {!row.timed && <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>}
              </div>
            )}
            {pairs.length > 0 && (
              <dl className="m-0 mt-1.5 grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                {pairs.map(({ col, value }) => (
                  <Fragment key={col.key}>
                    <dt className="truncate text-muted-foreground">
                      {col.kind === 'duration' && countdown !== null ? t('public.liveLeft') : col.label}
                    </dt>
                    <dd className={cn('m-0', col.kind === 'cell' && 'whitespace-pre-wrap')}>{value}</dd>
                  </Fragment>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ul>
  );
}
