import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, History } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useFeature } from '@/hooks/useEntitlements';
import { useAuth, useEffectiveUserId } from '@/features/auth/AuthContext';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { useIsMobile } from '@/hooks/use-mobile';
import type { RunOfShowCopySource, RunOfShowTemplate, RunOfShowVersion } from '@/data/runOfShow';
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
import { findProblems, problemRowTones } from '@/lib/runOfShow/problems';
import { ProblemsCheck } from '@/components/runOfShow/ProblemsCheck';
import { myMoments } from '@/lib/runOfShow/myMoments';
import { useRunOfShowLive, useServerNow, type LiveAction } from '@/hooks/useRunOfShowLive';
import { useRunOfShowFollow } from '@/hooks/useRunOfShowFollow';
import { useLiveCallerPresence } from '@/hooks/useLiveCallerPresence';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import { resolveColumns } from '@/lib/runOfShow/columns';
import { anchorForSession } from '@/lib/runOfShow/timing';
import {
  actualSeconds,
  elapsedSeconds,
  isCallable,
  isRunning,
  livePlannedEndMs,
  rowLiveStatuses,
  type LiveLogEntry,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';
import { buildRunOfShowView } from '@/lib/runOfShow/viewModel';
import { cn } from '@/lib/utils';
import { formatDateWithWeekday, formatWallClock } from '@/lib/dates';
import { showIdentityLabel } from '@/types';
import { RunOfShowMoreMenu } from '@/components/runOfShow/RunOfShowMoreMenu';
import { ExportRunOfShowMenu } from '@/components/runOfShow/ExportRunOfShowMenu';
import { ShareRunOfShowButton } from '@/components/runOfShow/ShareRunOfShowDialog';
import { PinnedScroll } from '@/components/runOfShow/PinnedScroll';
import { RunOfShowHeader, type RunOfShowSession } from '@/components/runOfShow/RunOfShowHeader';
import type { PlanStripFocus } from '@/components/runOfShow/live/PlanStrip';
import { ShowDateFormDialog } from '@/components/shows/ShowDateFormDialog';
import { useCan } from '@/hooks/useCapabilities';
import { usePageBreadcrumb } from '@/components/layout/pageBreadcrumb';
import { RunOfShowGrid } from '@/components/runOfShow/RunOfShowGrid';
import { ReplaceFromDateDialog } from '@/components/runOfShow/ReplaceFromDateDialog';
import { ReplaceFromTemplateDialog } from '@/components/runOfShow/ReplaceFromTemplateDialog';
import { StartFromPanel } from '@/components/runOfShow/StartFromPanel';
import { PageMini } from '@/components/minis/PageMini';
import { usePageMiniFolded } from '@/components/minis/usePageMiniFolded';
import { useColumnFocus } from '@/components/runOfShow/useColumnFocus';
import { sectionSpans } from '@/lib/runOfShow/sections';
import { RunOfShowReadTable } from '@/components/runOfShow/RunOfShowReadTable';
import { GoLiveButton } from '@/components/runOfShow/live/GoLiveButton';
import { useViewerZone, useWorkspaceZone } from '@/hooks/useWorkspaceZone';
import { zoneForDate } from '@/lib/timeZones';
import { LiveBar } from '@/components/runOfShow/live/LiveBar';
import { useRunOfShowActualsPanel } from '@/components/runOfShow/actuals/RunOfShowActualsPanel';
import { CallerBanner } from '@/components/runOfShow/live/CallerBanner';
import { CallerPhone } from '@/components/runOfShow/live/CallerPhone';
import { useStaleStepToast } from '@/components/runOfShow/live/useStaleStepToast';
import { HistoryPanel } from '@/components/runOfShow/history/HistoryPanel';
import { HistoryPreviewBanner } from '@/components/runOfShow/history/HistoryPreviewBanner';
import { RestoreVersionDialog } from '@/components/runOfShow/history/RestoreVersionDialog';
import { SaveVersionDialog } from '@/components/runOfShow/history/SaveVersionDialog';
import { FollowStatePill } from '@/components/runOfShow/follow/FollowStatePill';
import { ArtistFirstMomentLine, ArtistNextMomentLine } from '@/components/runOfShow/follow/ArtistMomentLine';
import { FollowPageHeader, FollowRows, FollowStickyFooter } from '@/components/runOfShow/follow/FollowLive';
import { FollowCardRows, FollowCards } from '@/components/runOfShow/follow/FollowCards';
import { PhoneFollowBand } from '@/components/runOfShow/follow/PhoneFollowBand';
import { toLiveRow } from '@/components/runOfShow/follow/followTiming';
import { useFollowScroll } from '@/components/runOfShow/follow/useFollowScroll';
import { useRowAway } from '@/components/runOfShow/live/useRowAway';
import { useStickyTop } from '@/components/runOfShow/useStickyTop';
import { openRunOfShowTimer } from '@/components/runOfShow/timer/openRunOfShowTimer';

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
  notesKey,
  currentRef,
  ...grid
}: Omit<GridProps, 'live'> & {
  running: RunOfShowLiveState | null;
  liveRows: LiveRow[];
  log: LiveLogEntry[];
  offsetMs: number;
  notesKey: string | null;
  currentRef: (el: HTMLElement | null) => void;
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
    const elapsed = elapsedSeconds(running, now);
    live = {
      statuses: rowLiveStatuses(liveRows, running, played),
      progress: planned > 0 ? Math.min(1, elapsed / planned) : 0,
      actual,
      // Untimed rows have no length to count down.
      remaining: current?.durationSeconds != null ? planned - elapsed : null,
      notesKey,
      currentRef,
    };
  }
  return <RunOfShowGrid {...grid} live={live} />;
}

/** The run of show for one date: header, session switch and the sheet. */
export default function RunOfShowPage() {
  const { showDateId = '' } = useParams<{ showDateId: string }>();
  const { t } = useTranslation('runOfShow');
  const orgZone = useWorkspaceZone();
  const viewerZone = useViewerZone();
  const { lang } = useLanguage();
  const { currentOrg, hasRole } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const dateQuery = useRunOfShowDate(showDateId);
  const date = dateQuery.data ?? null;
  // The date's show, for its default template.
  const showId = date?.show_id ?? null;
  const myBooking = useMyBookingStatusOnDate(showDateId);
  const { canView, canEdit, pending } = useRunOfShowAccess(myBooking.status);

  const sessions = date ? SESSIONS.filter((n) => anchorForSession(date, n) !== null) : [];
  const [picked, setPicked] = useState<RunOfShowSession | null>(null);
  // Edit schedule from the plan strip's Add start and Add length (manage_show_dates holders).
  const canManageShowDates = useCan('manage_show_dates');
  const [scheduleFocus, setScheduleFocus] = useState<PlanStripFocus | null>(null);
  const openSchedule = setScheduleFocus;
  // Top bar: Home > Dates (or the artist's way back) > this date's show and day.
  const backLink = useRunOfShowBackLink();
  usePageBreadcrumb(
    backLink.to,
    date && canView ? `${showIdentityLabel(date.show)} · ${formatDateWithWeekday(date.date)}` : null,
  );
  const session = picked && sessions.includes(picked) ? picked : (sessions[0] ?? 1);
  const anchor = date ? anchorForSession(date, session) : null;

  const { sheetQuery, sheet, view, showArtists, booked, isStaff } = useRunOfShowView({
    showDateId,
    anchor,
    plannedMinutes: date?.duration_minutes ?? null,
    enabled: canView,
  });
  useRunOfShowRealtime(sheet?.id ?? null, canView);
  // Readers who cannot edit follow the live show (staff over realtime, booked artists over the
  // polled follow read). Editors keep B1's live bar below and never get the follow view.
  const followQuery = useRunOfShowFollow({ sheetId: sheet?.id ?? null, staff: isStaff, enabled: canView && !canEdit });
  const followLive = canEdit ? null : followQuery.live;
  const following = followLive && isRunning(followLive) ? followLive : null;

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
  // The grid's Focus pick, per person per sheet. A view only: the stored column order stays.
  const [focusKey, setFocusKey] = useColumnFocus(meUserId, sheet?.id ?? null);
  const spans = useMemo(() => sectionSpans(view.rows), [view.rows]);
  const problems = useMemo(
    () =>
      canEdit
        ? findProblems({ rows: view.rows, totalSeconds: view.totalSeconds, delta: view.delta, anchor, booked: isStaff ? booked : null })
        : [],
    [canEdit, isStaff, view, anchor, booked],
  );
  const problemTones = useMemo(() => problemRowTones(problems), [problems]);
  // The guide folds away once the sheet has rows; the header's Guide button brings it back.
  const guideMini = usePageMiniFolded('runOfShow', hasRows || sheetQuery.isLoading);
  const jumpToSection = useCallback((sectionId: string) => {
    document
      .querySelector<HTMLElement>(`[data-row-id="${CSS.escape(sectionId)}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, []);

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
  // Actual vs plan: admins and the production team only, never while the sheet is live or paused.
  const actualsOn = useFeature('run_of_show') && (hasRole('admin') || hasRole('producer'));
  const actualSessions = useMemo(
    () => [date?.session_1 ?? null, date?.session_2 ?? null, date?.session_3 ?? null],
    [date],
  );
  const actuals = useRunOfShowActualsPanel({
    sheetId: sheet?.id ?? null,
    enabled: actualsOn,
    running: !!running,
    showDate: date?.date ?? '',
    showTitle: date ? showIdentityLabel(date.show) : '',
    venue: date?.venue ?? null,
    sessions: actualSessions,
    zone: date ? zoneForDate(date, orgZone) : orgZone,
    viewerZone,
    sheetRows: liveRows,
    plannedMinutes: date?.duration_minutes ?? null,
  });
  const takeOver = useCallback(() => void act({ kind: 'takeOver' }), [act]);

  // History (editors only). The list refetches as the sheet changes; a preview is keyed by
  // the entry's id, so it stays on the chosen version while others keep editing.
  // A booked artist's own rows: the moment lines and the accent edge in the table.
  const myArtistId = canEdit ? null : myBooking.artistId;
  const moments = useMemo(() => (myArtistId ? myMoments(view.rows, myArtistId) : []), [view.rows, myArtistId]);
  const mineIds = useMemo(() => new Set(moments.map((m) => m.rowId)), [moments]);
  const [onlyMine, setOnlyMine] = useState(false);
  // A booked artist on a phone reads the sheet as cards, with the dark Now and Up next band on top
  // while live (UX audit item 5).
  const phoneCards = isMobile && !!myArtistId;
  const [historyOpenRaw, setHistoryOpen] = useState(false);
  const historyOpen = historyOpenRaw && canEdit && !!sheet && !actuals.active;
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
  // A history preview (or its loading) replaces the plain read table, so the follow view, its
  // scroll and the ended pill step aside for it.
  const historyShown = !!preview || !!selected?.hasAfter;
  // The follow view only stands in for the plain read table.
  const followView = following && sheet && !historyShown ? following : null;
  const followScroll = useFollowScroll(followView?.currentRowId ?? null, !!followView);

  // Editors while live: the sheet follows the current row. The caller follows every step they
  // call (Next, Back); other editors land on the row once and then follow only after Back to row,
  // so a step someone else calls never pulls the sheet away from a cell they are editing.
  const liveRowId = running && canEdit ? running.currentRowId : null;
  const editorFollow = useFollowScroll(liveRowId, !!running && canEdit);
  const { rowRef: editorRowRef, setFollow: setEditorFollow } = editorFollow;
  useEffect(() => {
    if (liveRowId) setEditorFollow(isCaller);
  }, [liveRowId, isCaller, setEditorFollow]);
  const [currentEl, setCurrentEl] = useState<HTMLElement | null>(null);
  const currentRef = useCallback(
    (el: HTMLElement | null) => {
      if (liveRowId) editorRowRef(liveRowId)(el);
      setCurrentEl(el);
    },
    [liveRowId, editorRowRef],
  );
  const liveBarRef = useRef<HTMLDivElement>(null);
  // The band stuck at the top of the page (the live bar, else the toolbar): the grid's column
  // labels stick right under it.
  const pageRef = useRef<HTMLDivElement>(null);
  const [liveBarEl, setLiveBarEl] = useState<HTMLDivElement | null>(null);
  const [toolbarEl, setToolbarEl] = useState<HTMLDivElement | null>(null);
  const liveBarBox = useCallback((el: HTMLDivElement | null) => {
    liveBarRef.current = el;
    setLiveBarEl(el);
  }, []);
  const currentAway = useRowAway(liveRowId ? currentEl : null, liveBarRef);
  useStickyTop(pageRef, liveBarEl ?? toolbarEl);

  if (dateQuery.isLoading || pending || myBooking.isLoading) {
    return (
      <div className="space-y-3" data-testid="run-of-show-page-loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  // A missing date, an unreadable date and a viewer without access all look the same.
  if (!date || !canView) {
    return (
      <NotFound />
    );
  }

  // Hidden means hidden: a picked notes column shows only while it is visible.
  const notesColumn = sheet?.live_notes_column
    ? columns.find((c) => c.key === sheet.live_notes_column)
    : undefined;
  const showTitle = showIdentityLabel(date.show);
  const plannedMinutes = date.duration_minutes ?? null;
  const canEditSchedule =
    (hasRole('admin') || hasRole('producer')) && canManageShowDates && date.status !== 'cancelled';
  const venueZone = zoneForDate(date, orgZone);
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
        venueZone,
        viewerZone,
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

  const currentViewRow = liveRowId ? view.rows.find((r) => r.id === liveRowId) : undefined;
  // The live bar sticks to the top of the page while the sheet scrolls under it. When the
  // current row scrolls out of sight, a copy of it docks under the bar with Back to row.
  // A fragment, not a wrapper: a sticky element only sticks inside its parent, so the bar must
  // be a direct child of the page.
  const liveBand = liveProps ? (
    <>
      <div
        ref={liveBarBox}
        // The before layer paints over the page padding above the stuck bar, so rows that
        // scroll under it never peek out above it.
        className="sticky top-0 z-30 before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-background"
        data-testid="live-bar-sticky"
      >
        <LiveBar
          {...liveProps}
          isCaller={isCaller}
          onTakeOver={takeOver}
          onOpenTimer={sheet ? () => openRunOfShowTimer(date.id, sheet.id) : undefined}
          docked={
            currentAway && currentViewRow
              ? {
                  clock: currentViewRow.startClock !== null ? formatWallClock(currentViewRow.startClock) : null,
                  onBack: editorFollow.jumpToNow,
                }
              : null
          }
        />
      </div>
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
    </>
  ) : undefined;
  const canGoLive = canEdit && !!sheet && !running && !liveQuery.isLoading && !liveQuery.isError;
  const phoneBand =
    phoneCards && followView ? (
      <PhoneFollowBand
        live={followView}
        rows={view.rows}
        liveRows={liveRows}
        myArtistId={myArtistId}
        offsetMs={followQuery.offsetMs}
        venueZone={venueZone}
        context={[showTitle, date.venue].filter(Boolean).join(' · ')}
        plannedEndMs={livePlannedEndMs(followView, plannedMinutes, liveRows)}
        onOpenTimer={sheet ? () => openRunOfShowTimer(date.id, sheet.id) : undefined}
      />
    ) : undefined;
  const followBand = followView && !phoneCards ? (
    <div className="space-y-3">
    <FollowPageHeader
      live={followView}
      rows={liveRows}
      plannedEndMs={livePlannedEndMs(followView, plannedMinutes, liveRows)}
      offsetMs={followQuery.offsetMs}
      venueZone={venueZone}
      viewerZone={viewerZone}
    />
    {myArtistId && sheet && (
      <ArtistNextMomentLine
        live={followView}
        rows={view.rows}
        liveRows={liveRows}
        myArtistId={myArtistId}
        offsetMs={followQuery.offsetMs}
        venueZone={venueZone}
        viewerZone={viewerZone}
        onOpenTimer={() => openRunOfShowTimer(date.id, sheet.id)}
      />
    )}
    </div>
  ) : undefined;
  // Before the show (and outside a history preview), a booked artist sees when they are on.
  const showFirstMoment = !canEdit && !followView && !historyShown && moments.length > 0 && followLive?.state !== 'ended';
  const readView = showFirstMoment && onlyMine ? { ...view, rows: view.rows.filter((r) => mineIds.has(r.id)) } : view;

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
  let bodyScrolls = false;
  if (actuals.active) {
    body = actuals.content;
  } else if (sheetQuery.isLoading) {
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
    bodyScrolls = canEdit;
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
        notesKey={notesColumn?.key ?? null}
        currentRef={currentRef}
        focusKey={focusKey}
        problemTones={problemTones}
      />
    ) : phoneCards ? (
      followView ? (
        <FollowCardRows
          live={followView}
          view={view}
          liveRows={liveRows}
          columns={columns}
          offsetMs={followQuery.offsetMs}
          rowRef={followScroll.rowRef}
          mineIds={mineIds}
          myArtistId={myArtistId}
          notesKey={notesColumn?.key ?? null}
        />
      ) : (
        <FollowCards view={readView} columns={columns} mineIds={mineIds} myArtistId={myArtistId} notesKey={notesColumn?.key ?? null} />
      )
    ) : followView ? (
      <FollowRows
        live={followView}
        view={view}
        liveRows={liveRows}
        columns={columns}
        offsetMs={followQuery.offsetMs}
        rowRef={followScroll.rowRef}
        mineIds={mineIds}
      />
    ) : (
      <RunOfShowReadTable view={readView} columns={columns} mineIds={mineIds} />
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

  // The editor grid is on screen (not a preview, Actual vs plan, or a reader's view).
  const editorGridShown = bodyScrolls;
  // Things to check: editors on the grid, never while live.
  const checksShown = editorGridShown && !running;
  const artistsColumn = columns.find((c) => c.kind === 'artists') ?? null;
  // Focus offers the people column and each visible department column, by their names.
  const focusOptions = columns
    .filter((c) => c.kind === 'artists' || c.kind === 'cell')
    .map((c) => ({ key: c.key, label: c.label }));

  return (
    // No padding of its own: AppLayout's <main> pads every page, and a second p-6 doubled the gap.
    <div ref={pageRef} className="min-w-0 space-y-4">
      <RunOfShowHeader
        stickyToolbar={!liveBand && !phoneBand}
        toolbarRef={setToolbarEl}
        // Under the header row, the same seam as every other page. Folded once the sheet has
        // rows: the work comes first, and the header's Guide button opens it again.
        mini={<PageMini page="runOfShow" foldedByDefault={hasRows || sheetQuery.isLoading} cta="guide" foldedView="none" />}
        guide={
          guideMini.available
            ? {
                open: !guideMini.folded,
                onToggle: () => (guideMini.folded ? guideMini.unfold() : guideMini.fold()),
              }
            : undefined
        }
        spans={spans}
        onJump={editorGridShown ? jumpToSection : undefined}
        checks={
          checksShown ? (
            <ProblemsCheck
              problems={problems}
              onJump={jumpToSection}
              personAction={
                artistsColumn
                  ? { label: t('problems.focusColumn', { column: artistsColumn.label }), onClick: () => setFocusKey(artistsColumn.key) }
                  : undefined
              }
            />
          ) : undefined
        }
        focus={
          editorGridShown && focusOptions.length > 0
            ? { value: focusOptions.some((o) => o.key === focusKey) ? focusKey : null, options: focusOptions, onChange: setFocusKey }
            : undefined
        }
        hidePlanStrip={actuals.active || !!liveBand || !!phoneBand}
        onEditSchedule={canEditSchedule ? openSchedule : undefined}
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
        live={followBand}
        untimedCount={view.untimedCount}
        copiedFromLabel={
          canEdit && copiedFrom.data
            ? t('copy.copiedFrom', { dateLabel: formatDateWithWeekday(copiedFrom.data.date) })
            : undefined
        }
        access={
          sheet
            ? canEdit
              ? {
                  text: settings.artistAccess ? t('editor.artistsCanRead') : t('editor.artistsCannotRead'),
                  readable: settings.artistAccess,
                }
              : { text: t('editor.readOnly'), readable: true }
            : undefined
        }
        callerLabel={actuals.callerLabel ?? undefined}
        viewControls={actuals.controls ?? undefined}
        actions={
          actuals.active ? (
            actuals.exportControl ?? undefined
          ) : canEdit && sheet ? (
            <>
              <ShareRunOfShowButton
                sheet={sheet}
                dateIso={date.date}
                venueZone={venueZone}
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
                  live={!!running}
                  replaceSources={replaceSources.data ?? []}
                  onReplaceFrom={setReplaceSource}
                />
              )}
              {!previewing && canGoLive && (
                <GoLiveButton
                  dateIso={date.date}
                  venueZone={venueZone}
                  session={anchor ? session : null}
                  hasCallableRows={liveRows.some(isCallable)}
                  act={callLive}
                  pending={livePending}
                />
              )}
            </>
          ) : undefined
        }
      />
      {liveBand}
      {phoneBand}
      {/* Mounted only while open, so the page does not load the dialog's catalog reads. */}
      {canEditSchedule && scheduleFocus !== null && (
        <ShowDateFormDialog
          open
          onOpenChange={(open) => {
            if (!open) setScheduleFocus(null);
          }}
          mode="edit"
          focusField={scheduleFocus}
          showDate={date}
        />
      )}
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
          {canEdit && !!sheet && liveQuery.isError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{t('live.loadError')}</AlertDescription>
            </Alert>
          )}
          {!canEdit && !historyShown && followLive?.state === 'ended' && (
            <FollowStatePill live={followLive} currentTitle={null} venueZone={venueZone} />
          )}
          {showFirstMoment && (
            <ArtistFirstMomentLine moments={moments} onlyMine={onlyMine} onToggle={() => setOnlyMine(!onlyMine)} />
          )}
          {/* The editor grid scrolls sideways in its own box, under labels that stick. */}
          {bodyScrolls ? body : <PinnedScroll>{body}</PinnedScroll>}
          {followView && (
            <FollowStickyFooter
              follow={followScroll.follow}
              setFollow={followScroll.setFollow}
              jumpToNow={followScroll.jumpToNow}
              updatedAt={followQuery.updatedAt}
              reconnecting={followQuery.reconnecting}
              tracking={followQuery.tracking}
              viewerZone={viewerZone}
            />
          )}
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
