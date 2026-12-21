import { formatClockIn } from '@/lib/dates';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Metric } from '@/components/ui/metric';
import { cn } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TONES } from '@/components/ui/tones';
import { formatDiff, isOnTime, type ActualRow } from '@/lib/runOfShow/actuals';
import { formatDuration } from '@/lib/runOfShow/timing';
import { venueClock } from '../live/useLiveClock';
import { MARK, WithMetric } from '../live/WithMetric';
import { DiffBar } from './DiffBar';

type ItemRow = Extract<ActualRow, { kind: 'item' }>;

function DiffCell({ row }: { row: ItemRow }) {
  const { t } = useTranslation('runOfShow');
  const slot = 'min-w-24 shrink-0 whitespace-nowrap text-right';
  const quiet = (label: string) => (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="flex-1" />
      <span className={cn(slot, 'font-medium', TONES.neutral.fg)}>{label}</span>
    </span>
  );
  if (row.diffSeconds === null) return quiet(t('actuals.notPlayed'));
  // A row the caller stepped through is not a big early: it says Skipped and gets no bar.
  if (row.skipped) return quiet(t('actuals.skipped'));
  if (isOnTime(row.diffSeconds)) return quiet(t('actuals.onTime'));
  const { sign, text } = formatDiff(row.diffSeconds);
  const over = sign === 'late';
  return (
    <span className="flex items-center gap-2">
      <DiffBar earlyShare={row.earlyShare} lateShare={row.lateShare} tone={row.tone} />
      <span className={cn(slot, over ? 'font-semibold' : 'font-medium', TONES[row.tone].fg)}>
        <WithMetric
          text={t(over ? 'actuals.late' : 'actuals.early', { duration: MARK })}
          value={text}
          className={TONES[row.tone].fg}
        />
      </span>
    </span>
  );
}

export function ActualsTable({ rows, venueZone }: { rows: ActualRow[]; venueZone: string }) {
  const { t } = useTranslation('runOfShow');
  const metric = (text: string, className?: string) => (
    <Metric size="body" className={className}>
      {text}
    </Metric>
  );
  return (
    <div className="flex flex-col gap-3">
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-well-tint hover:bg-well-tint">
              <TableHead>{t('actuals.col.title')}</TableHead>
              <TableHead numeric>{t('actuals.col.planned')}</TableHead>
              <TableHead numeric>{t('actuals.col.started')}</TableHead>
              <TableHead numeric>{t('actuals.col.length')}</TableHead>
              <TableHead numeric>{t('actuals.col.took')}</TableHead>
              <TableHead>{t('actuals.col.diff')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) =>
              row.kind === 'section' ? (
                <TableRow key={row.key} className="bg-accent-tint hover:bg-accent-tint">
                  <TableCell colSpan={6} className="bg-accent-tint font-semibold">
                    {row.title}
                  </TableCell>
                </TableRow>
              ) : (
                <TableRow key={row.key}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      {row.title}
                      {row.removed && <Badge variant="neutral">{t('actuals.removed')}</Badge>}
                    </span>
                  </TableCell>
                  <TableCell numeric className="text-muted-foreground">
                    {row.plannedStartMs === null
                      ? null
                      : metric(formatClockIn(venueZone, new Date(row.plannedStartMs)), 'text-muted-foreground')}
                  </TableCell>
                  <TableCell numeric>
                    {row.actualStartMs === null ? null : metric(venueClock(row.actualStartMs, venueZone))}
                  </TableCell>
                  <TableCell numeric className="text-muted-foreground">
                    {metric(formatDuration(row.plannedSeconds), 'text-muted-foreground')}
                  </TableCell>
                  <TableCell numeric>
                    {row.actualSeconds === null ? null : metric(formatDuration(row.actualSeconds))}
                  </TableCell>
                  <TableCell>
                    <DiffCell row={row} />
                  </TableCell>
                </TableRow>
              ),
            )}
          </TableBody>
        </Table>
      </Card>
      <p className="m-0 text-caption text-muted-foreground">{t('actuals.footnote')}</p>
    </div>
  );
}
