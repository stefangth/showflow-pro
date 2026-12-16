import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffectiveUserId } from '@/features/auth/AuthContext';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { useIsMobile } from '@/hooks/use-mobile';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useRunOfShowCopySources, useRunOfShowSheetDate } from '@/hooks/useRunOfShow';
import { useMyBookingStatusOnDate } from '@/hooks/useMyBookingStatusOnDate';
import { useRunOfShowAccess } from '@/hooks/useRunOfShowAccess';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { useRunOfShowDate } from '@/hooks/useRunOfShowDate';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowSettings } from '@/hooks/useRunOfShowSettings';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { useRunOfShowLive, useServerNow, type LiveAction } from '@/hooks/useRunOfShowLive';
import { useLiveCallerPresence } from '@/hooks/useLiveCallerPresence';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import { resolveColumns } from '@/lib/runOfShow/columns';
import { anchorForSession } from '@/lib/runOfShow/timing';
import {
  actualSeconds,
  elapsedSeconds,
  isCallable,
  rowLiveStatuses,
  type LiveLogEntry,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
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
import { GoLiveButton } from '@/components/runOfShow/live/GoLiveButton';
import { LiveBar } from '@/components/runOfShow/live/LiveBar';
import { CallerBanner } from '@/components/runOfShow/live/CallerBanner';
import { CallerPhone } from '@/components/runOfShow/live/CallerPhone';
import { useStaleStepToast } from '@/components/runOfShow/live/useStaleStepToast';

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

type GridProps = React.ComponentProps<typeof RunOfShowGrid>;

/**
 * The editor grid with its live marks. The marks tick with the server clock, so the clock
 * lives here and only the grid re-renders each second, not the whole page.
 */
function EditorGrid({
  running,
  liveRows,
  log,
  offsetMs,
  ...grid
}: Omit<GridProps, 'live'> & {
  running: RunOfShowLiveState | null;
  liveRows: LiveRow[];
  log: LiveLogEntry[];
  offsetMs: number;
}) {
  // Idle sheets need no ticking; a slow interval keeps the hook unconditional.
  const now = useServerNow(offsetMs, running ? 1000 : 60_000);
  let live: GridProps['live'];
  if (running) {
    const played = new Set(log.flatMap((e) => (e.rowId ? [e.rowId] : [])));
    const current = liveRows.find((r) => r.id === running.currentRowId);
    const planned = current?.durationSeconds ?? 0;
    const actual = new Map<string, number>();
    for (const id of played) {
      const seconds = actualSeconds(id, log, now);
      if (seconds !== null) actual.set(id, seconds);
    }
    live = {
      statuses: rowLiveStatuses(liveRows, running, played),
      progress: planned > 0 ? Math.min(1, elapsedSeconds(running, now) / planned) : 0,
      actual,
    };
  }
  return <RunOfShowGrid {...grid} live={live} />;
}

function toLiveRow(row: RunOfShowViewRow): LiveRow {
  return { id: row.id, kind: row.kind, timed: row.timed, durationSeconds: row.durationSeconds, title: row.title };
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

  // Live show calling is for editors only: readers neither read the live state nor join presence.
  const meUserId = useEffectiveUserId() ?? null;
  const isMobile = useIsMobile();
  const liveQuery = useRunOfShowLive(sheet?.id ?? null, canEdit);
  const { act, offsetMs, log, pending: livePending } = liveQuery;
  // A failed read shows nothing live (the plan strip stays), never a stale live bar.
  const live = liveQuery.isError ? null : liveQuery.live;
  const running = live && (live.state === 'live' || live.state === 'paused') ? live : null;
  const isCaller = !!running && running.callerUserId === meUserId;
  const presence = useLiveCallerPresence(sheet?.id ?? null, canEdit ? running : null, meUserId);

  // True once this user called during the current run; a new run starts it over.
  const [callerRunId, setCallerRunId] = useState<string | null>(null);
  if (running?.runId && isCaller && callerRunId !== running.runId) setCallerRunId(running.runId);
  const wasCaller = !!running?.runId && callerRunId === running.runId;
  // "View sheet" on the phone layout, for this run only.
  const [sheetViewRunId, setSheetViewRunId] = useState<string | null>(null);

  const liveRows = useMemo(() => view.rows.map(toLiveRow), [view.rows]);
  const cellsByRow = useMemo(() => new Map(view.rows.map((r) => [r.id, r.cells])), [view.rows]);
  const artistsByRow = useMemo(
    () => new Map(view.rows.map((r) => [r.id, r.artists.map((a) => a.name).filter(Boolean)])),
    [view.rows],
  );
  const titleFor = useCallback(
    (rowId: string) => view.rows.find((r) => r.id === rowId)?.title ?? null,
    [view.rows],
  );
  const staleToast = useStaleStepToast(meUserId, titleFor);
  // A step refused because someone else stepped first may toast, with Back from the adopted state as undo.
  const callLive = useCallback(
    async (a: LiveAction) => {
      const before = live;
      const result = await act(a);
      if (a.kind === 'step' && before && result && !result.ok) {
        // The toast only fires once another editor is the caller, so Back is refused until we take over.
        staleToast(before, result, async () => {
          const taken = await act({ kind: 'takeOver' });
          if (taken?.ok) await act({ kind: 'step', dir: 'back' });
        });
      }
      return result;
    },
    [act, live, staleToast],
  );
  const takeOver = useCallback(() => void act({ kind: 'takeOver' }), [act]);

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

  // Hidden means hidden: a picked notes column shows only while it is visible.
  const notesColumn = sheet?.live_notes_column
    ? columns.find((c) => c.key === sheet.live_notes_column)
    : undefined;
  const showTitle = showIdentityLabel(date.show);
  const plannedMinutes = date.duration_minutes ?? null;
  const liveProps = running
    ? {
        showTitle,
        live: running,
        rows: liveRows,
        cellsByRow,
        notesKey: notesColumn?.key ?? null,
        notesLabel: notesColumn?.label ?? null,
        plannedMinutes,
        offsetMs,
        act: callLive,
        pending: livePending,
      }
    : null;

  if (liveProps && isMobile && isCaller && sheetViewRunId !== running?.runId) {
    return (
      <CallerPhone
        {...liveProps}
        artistsByRow={artistsByRow}
        onViewSheet={() => setSheetViewRunId(running?.runId ?? null)}
      />
    );
  }

  const liveBand = liveProps ? (
    <div className="space-y-3">
      <LiveBar {...liveProps} isCaller={isCaller} onTakeOver={takeOver} />
      {meUserId && (
        <CallerBanner
          live={liveProps.live}
          meUserId={meUserId}
          currentTitle={liveProps.live.currentRowId ? titleFor(liveProps.live.currentRowId) : null}
          absentSeconds={presence.absentSeconds}
          wasCaller={wasCaller}
          onTakeOver={takeOver}
        />
      )}
    </div>
  ) : undefined;
  const canGoLive = canEdit && !!sheet && !running && !liveQuery.isLoading && !liveQuery.isError;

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
      <EditorGrid
        sheet={sheet}
        view={view}
        columns={sheet.columns}
        showArtists={showArtists}
        booked={booked}
        defaultItemSeconds={settings.defaults.itemSeconds}
        running={running}
        liveRows={liveRows}
        log={log}
        offsetMs={offsetMs}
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
        showTitle={showTitle}
        dateIso={date.date}
        venue={date.venue}
        sessions={sessions}
        session={session}
        onSessionChange={setPicked}
        totalSeconds={view.totalSeconds}
        delta={view.delta}
        anchor={anchor}
        plannedMinutes={plannedMinutes}
        rows={view.rows}
        live={liveBand}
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
              {canGoLive && (
                <GoLiveButton
                  dateIso={date.date}
                  session={anchor ? session : null}
                  hasCallableRows={liveRows.some(isCallable)}
                  act={callLive}
                  pending={livePending}
                />
              )}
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
