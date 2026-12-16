import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RunOfShowArtistChips } from './RunOfShowArtistChips';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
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
import { notTimedHostKey, type RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';

type Props = {
  view: { rows: RunOfShowViewRow[] };
  /**
   * The visible columns in display order with their labels (resolveColumns, or the share
   * page's snapshot columns). The compact date tab passes the built-ins only.
   */
  columns: DisplayColumn[];
  /** Apply each column's saved width (the public page, where the table scrolls sideways). */
  useColumnWidths?: boolean;
};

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
      {row.startClock ?? formatDuration(row.offsetSeconds)}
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
function columnValue(row: RunOfShowViewRow, col: DisplayColumn): ReactNode {
  switch (col.kind) {
    case 'time':
      return <StartValue row={row} />;
    case 'duration':
      return <LengthValue row={row} />;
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
 * Read-only run of show table, in the sheet's column order and labels, so the read-only mode,
 * the date tab, the share page and the editor match. Sections and notes are full-width bands
 * whatever columns are shown. Clock times when the sheet has an anchor, otherwise offsets from
 * the start. An item left out of timing keeps A0's look: clock and length dimmed, the length
 * struck through, plus a pill under the length (or the next column in line when Length is hidden).
 */
export function RunOfShowReadTable({ view, columns, useColumnWidths = false }: Props) {
  const span = Math.max(1, columns.length);
  const markerKey = notTimedHostKey(columns);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((c) => (
            <TableHead key={c.key} style={useColumnWidths ? { width: c.width, minWidth: c.width } : undefined}>
              {c.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {view.rows.map((row) => {
          if (row.kind === 'section') {
            return (
              <TableRow key={row.id} className="bg-well-tint">
                <TableCell colSpan={span} className="font-semibold text-foreground">
                  {row.title}
                </TableCell>
              </TableRow>
            );
          }
          if (row.kind === 'note') {
            return (
              <TableRow key={row.id}>
                <TableCell colSpan={span} className="text-muted-foreground">
                  {row.title}
                </TableCell>
              </TableRow>
            );
          }
          return (
            <TableRow key={row.id}>
              {columns.map((c) => (
                <TableCell
                  key={c.key}
                  className={cn(c.kind === 'title' && 'text-foreground', c.kind === 'cell' && 'whitespace-pre-wrap')}
                >
                  {columnValue(row, c)}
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
export function RunOfShowReadList({ view, columns }: Omit<Props, 'useColumnWidths'>) {
  const { t } = useTranslation('runOfShow');
  const time = columns.find((c) => c.kind === 'time');
  const title = columns.find((c) => c.kind === 'title');
  const details = columns.filter((c) => c.kind !== 'time' && c.kind !== 'title');

  return (
    <ul role="list" className="m-0 list-none overflow-hidden rounded-card border border-border p-0 text-control">
      {view.rows.map((row) => {
        if (row.kind === 'section') {
          return (
            <li key={row.id} className="border-b border-border bg-well-tint px-4 py-2 font-semibold last:border-b-0">
              {row.title}
            </li>
          );
        }
        if (row.kind === 'note') {
          return (
            <li key={row.id} className="border-b border-border px-4 py-2.5 text-muted-foreground last:border-b-0">
              {row.title}
            </li>
          );
        }
        const pairs = details
          .map((c) => ({ col: c, value: columnValue(row, c) }))
          .filter((p) => p.value !== null);
        const titleText = title && row.title !== '' ? row.title : null;
        return (
          <li key={row.id} className="border-b border-border px-4 py-2.5 last:border-b-0">
            {(time || titleText || !row.timed) && (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                {time && (
                  <span className="text-muted-foreground">
                    <StartValue row={row} />
                  </span>
                )}
                {titleText && <span className="min-w-0 font-semibold text-foreground">{titleText}</span>}
                {!row.timed && <StatusPill tone="neutral">{t('grid.notTimed')}</StatusPill>}
              </div>
            )}
            {pairs.length > 0 && (
              <dl className="m-0 mt-1.5 grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-x-2 gap-y-0.5">
                {pairs.map(({ col, value }) => (
                  <Fragment key={col.key}>
                    <dt className="truncate text-muted-foreground">{col.label}</dt>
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
