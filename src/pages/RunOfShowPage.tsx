import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, History } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import { useLanguage } from '@/features/i18n/LanguageContext';
import type { RunOfShowCopySource, RunOfShowDate, RunOfShowTemplate, RunOfShowVersion } from '@/data/runOfShow';
import {
  useRunOfShowCopySources,
  useRunOfShowSheetDate,
  useRunOfShowVersionState,
  useRunOfShowVersions,
} from '@/hooks/useRunOfShow';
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
import { buildRunOfShowView } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';
import { formatDateWithWeekday } from '@/lib/dates';
import { showIdentityLabel } from '@/types';
import { RunOfShowMoreMenu } from '@/components/runOfShow/RunOfShowMoreMenu';
import { ExportRunOfShowMenu } from '@/components/runOfShow/ExportRunOfShowMenu';
import { ShareRunOfShowButton } from '@/components/runOfShow/ShareRunOfShowDialog';
import { RunOfShowHeader, type RunOfShowSession } from '@/components/runOfShow/RunOfShowHeader';
import { RunOfShowGrid } from '@/components/runOfShow/RunOfShowGrid';
import { CopySourcePicker } from '@/components/runOfShow/CopySourcePicker';
import { ReplaceFromDateDialog } from '@/components/runOfShow/ReplaceFromDateDialog';
import { ReplaceFromTemplateDialog } from '@/components/runOfShow/ReplaceFromTemplateDialog';
import { StartFromPanel } from '@/components/runOfShow/StartFromPanel';
import { PageMini } from '@/components/minis/PageMini';
import { RunOfShowReadTable } from '@/components/runOfShow/RunOfShowReadTable';
import { HistoryPanel } from '@/components/runOfShow/history/HistoryPanel';
import { HistoryPreviewBanner } from '@/components/runOfShow/history/HistoryPreviewBanner';
import { RestoreVersionDialog } from '@/components/runOfShow/history/RestoreVersionDialog';
import { SaveVersionDialog } from '@/components/runOfShow/history/SaveVersionDialog';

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
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const dateQuery = useRunOfShowDate(showDateId);
  const date = dateQuery.data ?? null;
  // The date's show, for its default template. Read defensively: fetchRunOfShowDate does
  // not select show_id yet, so this stays null until it does.
  const showId = (date as (RunOfShowDate & { show_id?: string | null }) | null)?.show_id ?? null;
  const myBooking = useMyBookingStatusOnDate(showDateId);
  const { canView, canEdit, pending } = useRunOfShowAccess(myBooking.status);

  const sessions = date ? SESSIONS.filter((n) => anchorForSession(date, n) !== null) : [];
  const [picked, setPicked] = useState<RunOfShowSession | null>(null);
  const session = picked && sessions.includes(picked) ? picked : (sessions[0] ?? 1);
  const anchor = date ? anchorForSession(date, session) : null;

  const { sheetQuery, sheet, view, showArtists, booked, isStaff } = useRunOfShowView({
    showDateId,
    anchor,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  useRunOfShowRealtime(sheet?.id ?? null, canView);

  const [replaceSource, setReplaceSource] = useState<RunOfShowCopySource | null>(null);
  const [replaceTemplate, setReplaceTemplate] = useState<RunOfShowTemplate | null>(null);
  const hasRows = view.rows.length > 0;
  // Replace needs a non-empty sheet; the source list and provenance are editor-only.
  const replaceSources = useRunOfShowCopySources(canEdit && !!sheet && hasRows ? showDateId : null);
  const copiedFrom = useRunOfShowSheetDate(canEdit ? (sheet?.copied_from_sheet_id ?? null) : null);
  // Item length, share defaults and the two switches only matter to an editor.
  const { settings } = useRunOfShowSettings({ enabled: canEdit });
  const builtinLabels = useBuiltinColumnLabels();
  // The visible columns in the sheet's order and names, for the read view and the export.
  const columns = sheet ? resolveColumns(sheet, builtinLabels, showArtists) : [];

  // History (editors only). The list refetches as the sheet changes; a preview is keyed by
  // the entry's id, so it stays on the chosen version while others keep editing.
  const [historyOpenRaw, setHistoryOpen] = useState(false);
  const historyOpen = historyOpenRaw && canEdit && !!sheet;
  // The selection is an id: the entry is read from the current list, so hasAfter follows a
  // newer edit, and an entry that leaves the list (pruned) ends the preview.
  const versions = useRunOfShowVersions(historyOpen ? (sheet?.id ?? null) : null, sheet?.updated_at);
  const [selectedEntry, setSelectedEntry] = useState<RunOfShowVersion | null>(null);
  const selectedId = selectedEntry?.id ?? null;
  // While the list has no data (reloading), the entry as it was chosen stands in, so the
  // preview stays. A loaded list that lacks the id ends the preview.
  const foundSelected = selectedId ? (versions.data?.find((v) => v.id === selectedId) ?? null) : null;
  const selected = historyOpen && selectedEntry ? (versions.data ? foundSelected : selectedEntry) : null;
  const historyHeadingRef = useRef<HTMLHeadingElement>(null);
  const [savingVersion, setSavingVersion] = useState(false);
  const [restoring, setRestoring] = useState<RunOfShowVersion | null>(null);
  const versionState = useRunOfShowVersionState(selected?.hasAfter ? selected.id : null);
  const previewState = selected?.hasAfter ? versionState.data : undefined;
  const preview = useMemo(() => {
    if (!previewState) return null;
    const snap = previewState.snapshot;
    return {
      view: buildRunOfShowView({
        rows: snap.rows,
        artistNames: previewState.artistNames.map((a) => ({ artist_id: a.id, name: a.name })),
        bookedArtistIds: isStaff ? new Set(booked.map((b) => b.artistId)) : null,
        anchor,
        plannedMinutes: date?.duration_minutes ?? null,
      }),
      columns: resolveColumns(snap, builtinLabels, showArtists),
    };
  }, [previewState, isStaff, booked, anchor, date?.duration_minutes, builtinLabels, showArtists]);
  // An entry the list offered as restorable whose state came back empty (it became the
  // current sheet, or was pruned): show it as the sheet as it is now, not an empty grid.
  const bannerVersion = selected
    ? { ...selected, hasAfter: selected.hasAfter && previewState !== null }
    : null;
  const leavePreview = () => setSelectedEntry(null);
  // A previewed state is on screen (or loading): the header's editing actions would act on
  // the live sheet behind the "Read only" banner, so they step aside and Export follows it.
  const previewing = !!bannerVersion?.hasAfter;
  const exportSource = previewing ? preview : { view, columns };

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
      orgId={orgId}
      showId={showId}
      hasSheet={!!sheet}
      lang={lang}
      onTargetNotEmpty={setReplaceSource}
      onTemplateTargetNotEmpty={setReplaceTemplate}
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
  } else if (selected?.hasAfter && versionState.isLoading) {
    body = <Skeleton className="h-40 w-full" data-testid="history-preview-loading" />;
  } else if (selected?.hasAfter && versionState.isError) {
    body = (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{t('history.previewError')}</AlertDescription>
      </Alert>
    );
  } else if (preview) {
    body = <RunOfShowReadTable view={preview.view} columns={preview.columns} />;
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
              {!previewing && hasRows && (replaceSources.data?.length ?? 0) > 0 && (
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
              {exportSource && exportSource.view.rows.length > 0 && (
                <ExportRunOfShowMenu
                  showTitle={showIdentityLabel(date.show)}
                  dateIso={date.date}
                  venue={date.venue}
                  session={anchor ? session : null}
                  anchor={anchor}
                  multipleSessions={sessions.length > 1}
                  view={exportSource.view}
                  columns={exportSource.columns}
                />
              )}
              <Button
                type="button"
                variant="outline"
                aria-pressed={historyOpen}
                className={cn(historyOpen && 'border-accent-500 bg-accent-tint text-accent-text hover:bg-accent-tint')}
                onClick={() => {
                  if (historyOpen) setSelectedEntry(null);
                  setHistoryOpen(!historyOpen);
                }}
              >
                <History className="h-4 w-4" aria-hidden="true" />
                {t('history.button')}
              </Button>
              {!previewing && hasRows && (
                <RunOfShowMoreMenu
                  sheetId={sheet.id}
                  dateIso={date.date}
                  rowCount={view.rows.length}
                  refreshing={sheetQuery.isFetching}
                  orgId={orgId}
                  showId={showId}
                  showTitle={showIdentityLabel(date.show)}
                  totalSeconds={view.totalSeconds}
                  columnCount={sheet.columns.length}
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
      <ReplaceFromTemplateDialog
        showDateId={showDateId}
        template={replaceTemplate}
        refreshing={sheetQuery.isFetching}
        onClose={() => setReplaceTemplate(null)}
      />
      <div className={cn(historyOpen && 'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_360px]')}>
        <div className="min-w-0 space-y-3">
          {bannerVersion && (
            <HistoryPreviewBanner
              version={bannerVersion}
              onBack={leavePreview}
              onRestore={() => setRestoring(selected)}
            />
          )}
          <div className="overflow-x-auto">{body}</div>
        </div>
        {historyOpen && sheet && (
          <HistoryPanel
            sheetId={sheet.id}
            columns={sheet.columns}
            refreshKey={sheet.updated_at}
            selectedId={selected?.id ?? null}
            onSelect={(v) => setSelectedEntry(v)}
            headingRef={historyHeadingRef}
            onSave={() => setSavingVersion(true)}
          />
        )}
      </div>
      {sheet && canEdit && (
        <>
          <SaveVersionDialog sheetId={sheet.id} open={savingVersion} onClose={() => setSavingVersion(false)} />
          <RestoreVersionDialog
            version={restoring}
            onClose={() => setRestoring(null)}
            returnFocusTo={historyHeadingRef}
            onDone={() => {
              setRestoring(null);
              leavePreview();
            }}
          />
        </>
      )}
    </div>
  );
}
