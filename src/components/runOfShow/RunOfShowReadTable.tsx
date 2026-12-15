import { useTranslation } from 'react-i18next';
import { RunOfShowArtistChips } from './RunOfShowArtistChips';
import { Metric } from '@/components/ui/metric';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { RunOfShowColumn } from '@/data/runOfShow';
import { formatDuration } from '@/lib/runOfShow/timing';
import { visibleColumns, type RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

type Props = {
  view: { rows: RunOfShowViewRow[] };
  /** Department columns. Hidden ones are skipped; pass [] for the compact layout. */
  columns: RunOfShowColumn[];
  showArtists: boolean;
  /** Apply each column's saved width (the public page, where the table scrolls sideways). */
  useColumnWidths?: boolean;
};

/**
 * Read-only run of show table, in the editor grid's column order (Time, Length, Title,
 * artists, departments) so the read-only mode and the editor match. Shared by the cockpit tab, the editor's read-only mode and
 * the public page. Clock times when the sheet has an anchor, otherwise offsets from the start.
 */
export function RunOfShowReadTable({ view, columns, showArtists, useColumnWidths = false }: Props) {
  const { t } = useTranslation('runOfShow');
  const cols = visibleColumns(columns);
  const span = 3 + (showArtists ? 1 : 0) + cols.length;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('columns.time')}</TableHead>
          <TableHead>{t('columns.duration')}</TableHead>
          <TableHead>{t('columns.title')}</TableHead>
          {showArtists && <TableHead>{t('columns.artists')}</TableHead>}
          {cols.map((c) => (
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
              <TableCell>
                <Metric size="body">{row.startClock ?? formatDuration(row.offsetSeconds)}</Metric>
              </TableCell>
              <TableCell>
                {row.durationSeconds === null ? null : (
                  <Metric size="body">{formatDuration(row.durationSeconds)}</Metric>
                )}
              </TableCell>
              <TableCell className="text-foreground">{row.title}</TableCell>
              {showArtists && (
                <TableCell>
                  <RunOfShowArtistChips artists={row.artists} />
                </TableCell>
              )}
              {cols.map((c) => (
                <TableCell key={c.key} className="whitespace-pre-wrap">
                  {row.cells[c.key] ?? ''}
                </TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
