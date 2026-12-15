import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/ui/status-pill';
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
};

/**
 * Read-only run of show table. Shared by the cockpit tab, the editor's read-only mode and
 * the public page. Clock times when the sheet has an anchor, otherwise offsets from the start.
 */
export function RunOfShowReadTable({ view, columns, showArtists }: Props) {
  const { t } = useTranslation('runOfShow');
  const cols = visibleColumns(columns);
  const span = 3 + (showArtists ? 1 : 0) + cols.length;

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('columns.time')}</TableHead>
          <TableHead>{t('columns.title')}</TableHead>
          <TableHead>{t('columns.duration')}</TableHead>
          {showArtists && <TableHead>{t('columns.artists')}</TableHead>}
          {cols.map((c) => (
            <TableHead key={c.key}>{c.label}</TableHead>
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
              <TableCell className="text-foreground">{row.title}</TableCell>
              <TableCell>
                {row.durationSeconds === null ? null : (
                  <Metric size="body">{formatDuration(row.durationSeconds)}</Metric>
                )}
              </TableCell>
              {showArtists && (
                <TableCell>
                  <div className="flex flex-wrap gap-1.5">
                    {row.artists.map((a) => (
                      <span key={a.artistId} className="inline-flex items-center gap-1.5">
                        {a.name !== '' && <span>{a.name}</span>}
                        {!a.stillBooked && (
                          <StatusPill tone="risk">{t('artists.noLongerBooked')}</StatusPill>
                        )}
                      </span>
                    ))}
                  </div>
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
