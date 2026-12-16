import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/features/i18n/LanguageContext';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useRunOfShowCopySources, useRunOfShowSheetDate } from '@/hooks/useRunOfShow';
import { useMyBookingStatusOnDate } from '@/hooks/useMyBookingStatusOnDate';
import { useRunOfShowAccess } from '@/hooks/useRunOfShowAccess';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { useRunOfShowDate } from '@/hooks/useRunOfShowDate';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowSettings } from '@/hooks/useRunOfShowSettings';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import { resolveColumns } from '@/lib/runOfShow/columns';
import { anchorForSession } from '@/lib/runOfShow/timing';
import { formatDateWithWeekday } from '@/lib/dates';
import { showIdentityLabel } from '@/types';
import { RunOfShowMoreMenu } from '@/components/runOfShow/RunOfShowMoreMenu';
import { ExportRunOfShowMenu } from '@/components/runOfShow/ExportRunOfShowMenu';
import { ShareRunOfShowButton } from '@/components/runOfShow/ShareRunOfShowDialog';
import { RunOfShowHeader, type RunOfShowSession } from '@/components/runOfShow/RunOfShowHeader';
import { RunOfShowGrid } from '@/components/runOfShow/RunOfShowGrid';
import { CopySourcePicker } from '@/components/runOfShow/CopySourcePicker';
import { ReplaceFromDateDialog } from '@/components/runOfShow/ReplaceFromDateDialog';
import { StartFromPanel } from '@/components/runOfShow/StartFromPanel';
import { PageMini } from '@/components/minis/PageMini';
import { RunOfShowReadTable } from '@/components/runOfShow/RunOfShowReadTable';

const SESSIONS: RunOfShowSession[] = [1, 2, 3];

function NotFound() {
  const { t } = useTranslation('runOfShow');
  const navigate = useNavigate();
  const back = useRunOfShowBackLink();
  return (
    <EmptyState
      title={t('editor.notFound')}
      action={{ label: t(back.labelKey), onClick: () => navigate(back.to) }}
    />
  );
}

/** The run of show for one date: header, session switch and the sheet. */
export default function RunOfShowPage() {
  const { showDateId = '' } = useParams<{ showDateId: string }>();
  const { t } = useTranslation('runOfShow');
  const { lang } = useLanguage();
  const dateQuery = useRunOfShowDate(showDateId);
  const date = dateQuery.data ?? null;
  const myBooking = useMyBookingStatusOnDate(showDateId);
  const { canView, canEdit, pending } = useRunOfShowAccess(myBooking.status);

  const sessions = date ? SESSIONS.filter((n) => anchorForSession(date, n) !== null) : [];
  const [picked, setPicked] = useState<RunOfShowSession | null>(null);
  const session = picked && sessions.includes(picked) ? picked : (sessions[0] ?? 1);
  const anchor = date ? anchorForSession(date, session) : null;

  const { sheetQuery, sheet, view, showArtists, booked } = useRunOfShowView({
    showDateId,
    anchor,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  useRunOfShowRealtime(sheet?.id ?? null, canView);

  const [replaceSource, setReplaceSource] = useState<RunOfShowCopySource | null>(null);
  const hasRows = view.rows.length > 0;
  // Replace needs a non-empty sheet; the source list and provenance are editor-only.
  const replaceSources = useRunOfShowCopySources(canEdit && !!sheet && hasRows ? showDateId : null);
  const copiedFrom = useRunOfShowSheetDate(canEdit ? (sheet?.copied_from_sheet_id ?? null) : null);
  // Item length, share defaults and the two switches only matter to an editor.
  const { settings } = useRunOfShowSettings({ enabled: canEdit });
  const builtinLabels = useBuiltinColumnLabels();
  // The visible columns in the sheet's order and names, for the read view and the export.
  const columns = sheet ? resolveColumns(sheet, builtinLabels, showArtists) : [];

  if (dateQuery.isLoading || pending || myBooking.isLoading) {
    return (
      <div className="space-y-3 p-6" data-testid="run-of-show-page-loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // A missing date, an unreadable date and a viewer without access all look the same.
  if (!date || !canView) {
    return (
      <div className="p-6">
        <NotFound />
      </div>
    );
  }

  const startFrom = (
    <StartFromPanel
      showDateId={date.id}
      showTitle={showIdentityLabel(date.show)}
      hasSheet={!!sheet}
      lang={lang}
      onTargetNotEmpty={setReplaceSource}
    />
  );

  let body: React.ReactNode;
  if (sheetQuery.isLoading) {
    body = <Skeleton className="h-40 w-full" data-testid="run-of-show-loading" />;
  } else if (sheetQuery.isError) {
    body = (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{t('editor.loadError')}</AlertDescription>
      </Alert>
    );
  } else if (!sheet) {
    body = canEdit ? (
      startFrom
    ) : (
      <EmptyState title={t('editor.notReady')} reason={t('editor.notReadyReason')} />
    );
  } else {
    const grid = canEdit ? (
      <RunOfShowGrid
        sheet={sheet}
        view={view}
        columns={sheet.columns}
        showArtists={showArtists}
        booked={booked}
        defaultItemSeconds={settings.defaults.itemSeconds}
      />
    ) : (
      <RunOfShowReadTable view={view} columns={columns} />
    );
    body = canEdit && view.rows.length === 0 ? (
      <div className="space-y-4">
        {startFrom}
        {grid}
      </div>
    ) : (
      grid
    );
  }

  return (
    <div className="min-w-0 space-y-4 p-6">
      <RunOfShowHeader
        showTitle={showIdentityLabel(date.show)}
        dateIso={date.date}
        venue={date.venue}
        sessions={sessions}
        session={session}
        onSessionChange={setPicked}
        totalSeconds={view.totalSeconds}
        delta={view.delta}
        anchor={anchor}
        plannedMinutes={date.duration_minutes ?? null}
        rows={view.rows}
        untimedCount={view.untimedCount}
        copiedFromLabel={
          canEdit && copiedFrom.data
            ? t('copy.copiedFrom', { dateLabel: formatDateWithWeekday(copiedFrom.data.date) })
            : undefined
        }
        note={
          sheet
            ? canEdit
              ? settings.artistAccess
                ? t('editor.artistsCanRead')
                : t('editor.artistsCannotRead')
              : t('editor.readOnly')
            : undefined
        }
        extraActions={
          canEdit && sheet ? (
            <>
              {hasRows && (replaceSources.data?.length ?? 0) > 0 && (
                <CopySourcePicker
                  sources={replaceSources.data ?? []}
                  onPick={setReplaceSource}
                  label={t('copy.replaceFrom')}
                />
              )}
              <ShareRunOfShowButton
                sheet={sheet}
                dateIso={date.date}
                expiryOption={settings.defaults.shareExpiry}
                sharingOn={settings.shareLinks}
              />
              {hasRows && (
                <ExportRunOfShowMenu
                  showTitle={showIdentityLabel(date.show)}
                  dateIso={date.date}
                  venue={date.venue}
                  session={anchor ? session : null}
                  anchor={anchor}
                  multipleSessions={sessions.length > 1}
                  view={view}
                  columns={columns}
                />
              )}
              {hasRows && (
                <RunOfShowMoreMenu
                  sheetId={sheet.id}
                  dateIso={date.date}
                  rowCount={view.rows.length}
                  refreshing={sheetQuery.isFetching}
                />
              )}
            </>
          ) : undefined
        }
      />
      <PageMini page="runOfShow" />
      <ReplaceFromDateDialog
        showDateId={showDateId}
        source={replaceSource}
        currentRowCount={view.rows.length}
        refreshing={sheetQuery.isFetching}
        onClose={() => setReplaceSource(null)}
      />
      <div className="overflow-x-auto">{body}</div>
    </div>
  );
}
