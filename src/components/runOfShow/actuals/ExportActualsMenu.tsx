import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { termLabel } from '@/i18n/terms';
import { useOrgKind } from '@/hooks/useOrgKind';
import { formatClockIn, formatTimestampLocal } from '@/lib/dates';
import type { ActualRow, ActualRun, ActualSummary } from '@/lib/runOfShow/actuals';
import { buildActualsCsv, type ActualsExportLabels } from '@/lib/runOfShow/exportActualsCsv';
import { csvDelimiterFor, downloadBlob, exportFileName } from '@/lib/runOfShow/exportCsv';
import { formatDuration } from '@/lib/runOfShow/timing';
import { clockIn } from '@/lib/timeZones';
import { runDayKey, runWhenLabel } from './runWhen';

export type ExportActualsMenuProps = {
  showTitle: string;
  dateIso: string;
  venue: string | null;
  run: ActualRun;
  rows: ActualRow[];
  summary: ActualSummary;
  zone: string;
  /** "called by Anna K." for the latest run, else null. */
  calledBy: string | null;
  /** Another kept run started on the same day: the file name gets this run's start time too. */
  sharesDay?: boolean;
};

/**
 * Export of the actual vs plan table: a PDF for printing and a CSV for spreadsheets, both as on
 * screen. The PDF renderer is loaded on first use.
 */
export function ExportActualsMenu(props: ExportActualsMenuProps) {
  const { t, i18n } = useTranslation('runOfShow');
  const orgKind = useOrgKind();
  const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
  const moduleName = termLabel('runOfShow', lang, orgKind);
  const [busy, setBusy] = useState(false);

  // A run that started on another day than the show date (a rehearsal) gets that day in its file
  // name, so exports of several runs of one date do not overwrite each other.
  const runDay = runDayKey(props.run, props.zone);
  // Two runs on one day (an afternoon run through and the evening show) also get the start time.
  const runToken =
    [runDay !== props.dateIso ? runDay : null, props.sharesDay ? clockIn(props.zone, new Date(props.run.startedAt)).replace(':', '') : null]
      .filter(Boolean)
      .join('-') || null;

  const fileName = (ext: 'csv' | 'pdf') =>
    exportFileName({
      run: runToken,
      stem: moduleName,
      dateIso: props.dateIso,
      showTitle: props.showTitle,
      ext,
      variant: 'actual',
    });

  const labels = (): ActualsExportLabels => ({
    kind: t('export.kind'),
    kinds: { item: t('kinds.item'), section: t('kinds.section') },
    title: t('actuals.col.title'),
    plannedStart: t('actuals.exportCol.plannedStart'),
    actualStart: t('actuals.exportCol.actualStart'),
    plannedLength: t('actuals.exportCol.plannedLength'),
    actualLength: t('actuals.exportCol.actualLength'),
    difference: t('actuals.exportCol.difference'),
    early: t('actuals.exportCol.early'),
    onTime: t('actuals.onTime'),
    notPlayed: t('actuals.notPlayed'),
    removed: t('actuals.removed'),
  });

  function exportCsv() {
    try {
      const csv = buildActualsCsv({
        rows: props.rows,
        zone: props.zone,
        labels: labels(),
        delimiter: csvDelimiterFor(lang),
      });
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName('csv'));
    } catch {
      toast.error(t('export.failed'));
    }
  }

  async function exportPdf() {
    if (busy) return;
    setBusy(true);
    try {
      const { renderRunOfShowActualsPdf } = await import('@/lib/runOfShow/pdf/renderRunOfShowActualsPdf');
      const { summary, zone } = props;
      const summaryLine = t('actuals.summaryLine', {
        started: formatClockIn(zone, new Date(summary.startedMs), true),
        ended: formatClockIn(zone, new Date(summary.endedMs), true),
        length: formatDuration(summary.lengthSeconds),
        planned: formatDuration(summary.plannedLengthSeconds),
      });
      const kind = props.run.kind === 'show' ? t('actuals.runShow') : t('actuals.runRehearsal');
      const blob = await renderRunOfShowActualsPdf({
        eyebrow: moduleName,
        showTitle: props.showTitle,
        subtitle: [kind, runWhenLabel(props.run, zone), props.venue, props.calledBy]
          .filter(Boolean)
          .join(' · '),
        summaryLine,
        exportedLine: t('export.exportedAt', { when: formatTimestampLocal(new Date().toISOString()) }),
        rows: props.rows,
        zone,
        labels: labels(),
        pageLabel: (page, total) => t('export.page', { page, total }),
      });
      downloadBlob(blob, fileName('pdf'));
    } catch {
      toast.error(t('export.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DropdownMenu>
      <span role="status" className="sr-only">
        {busy ? t('export.preparing') : ''}
      </span>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" aria-busy={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busy ? t('export.preparing') : t('actuals.export')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void exportPdf()}>
          <FileText className="h-4 w-4" />
          {t('export.pdf')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={exportCsv}>
          <FileSpreadsheet className="h-4 w-4" />
          {t('export.csv')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
