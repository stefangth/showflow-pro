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
import type { RunOfShowColumn } from '@/data/runOfShow';
import { termLabel } from '@/i18n/terms';
import { formatDateWithWeekday, formatTimestampLocal } from '@/lib/dates';
import {
  buildRunOfShowCsv,
  csvDelimiterFor,
  downloadBlob,
  exportFileName,
} from '@/lib/runOfShow/exportCsv';
import { formatDuration, type planDelta } from '@/lib/runOfShow/timing';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';

export type ExportRunOfShowProps = {
  showTitle: string;
  dateIso: string;
  venue: string | null;
  /** The session the clock times follow, or null when the date has no session time. */
  session: number | null;
  /** The session's start time ("20:00" or "20:00:00"), or null for times counted from the start. */
  anchor: string | null;
  /** Adds the session to the file name, so exports of different sessions do not overwrite each other. */
  multipleSessions: boolean;
  view: {
    rows: RunOfShowViewRow[];
    totalSeconds: number;
    /** Item rows left out of timing; the PDF total line names them when above zero. */
    untimedCount?: number;
    delta: ReturnType<typeof planDelta>;
  };
  columns: RunOfShowColumn[];
  showArtists: boolean;
};

/**
 * Export menu for editors: a PDF for printing (A4 landscape, rendered in the browser)
 * and a CSV for spreadsheets. Both follow what is on screen: the chosen session's clock
 * times and the visible columns only. The PDF renderer is loaded on first use.
 */
export function ExportRunOfShowMenu(props: ExportRunOfShowProps) {
  const { t, i18n } = useTranslation('runOfShow');
  const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
  const moduleName = termLabel('runOfShow', lang);
  const [busy, setBusy] = useState(false);

  const fileName = (ext: 'csv' | 'pdf') =>
    exportFileName({
      stem: moduleName,
      dateIso: props.dateIso,
      showTitle: props.showTitle,
      session: props.multipleSessions ? props.session : null,
      ext,
    });

  const labels = {
    time: t('columns.time'),
    duration: t('columns.duration'),
    title: t('columns.title'),
    artists: t('columns.artists'),
  };

  function exportCsv() {
    try {
      const csv = buildRunOfShowCsv({
        rows: props.view.rows,
        columns: props.columns,
        showArtists: props.showArtists,
        delimiter: csvDelimiterFor(lang),
        labels: {
          ...labels,
          timed: t('export.timed'),
          yes: t('export.yes'),
          no: t('export.no'),
          kind: t('export.kind'),
          kinds: { item: t('kinds.item'), section: t('kinds.section'), note: t('kinds.note') },
        },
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
      const { renderRunOfShowPdf } = await import('@/lib/runOfShow/pdf/renderRunOfShowPdf');
      const { delta, totalSeconds, untimedCount = 0 } = props.view;
      const totalLine = [
        t('total.label', { duration: formatDuration(totalSeconds) }),
        delta === null
          ? t('total.noPlan')
          : delta.state === 'on'
            ? t('total.on')
            : t(`total.${delta.state}`, { duration: formatDuration(delta.deltaSeconds) }),
        // The on-screen line wraps the count in <m> for a Metric; the PDF wants plain text.
        ...(untimedCount > 0 ? [t('total.untimed', { count: untimedCount }).replace(/<\/?m>/g, '')] : []),
      ].join(' · ');
      const timing =
        props.anchor && props.session
          ? t('export.sessionAt', { n: props.session, time: props.anchor.slice(0, 5) })
          : t('tab.relativeCaption');
      const blob = await renderRunOfShowPdf({
        rows: props.view.rows,
        columns: props.columns,
        showArtists: props.showArtists,
        eyebrow: moduleName,
        showTitle: props.showTitle,
        subtitle: [formatDateWithWeekday(props.dateIso), props.venue, timing].filter(Boolean).join(' · '),
        totalLine,
        exportedLine: t('export.exportedAt', { when: formatTimestampLocal(new Date().toISOString()) }),
        labels,
        pageLabel: (page, total) => t('export.page', { page, total }),
        emptyLine: t('tab.empty'),
        notTimedLabel: t('grid.notTimed'),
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
      {/* Announces the slow PDF step; the trigger stays focusable so keyboard focus is kept. */}
      <span role="status" className="sr-only">
        {busy ? t('export.preparing') : ''}
      </span>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" aria-busy={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busy ? t('export.preparing') : t('export.button')}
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
