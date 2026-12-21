import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ChevronDown, UserRound } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { Skeleton } from '@/components/ui/skeleton';
import { runOfShowPath } from '@/config/app.config';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowSettings } from '@/hooks/useRunOfShowSettings';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import { resolveColumns, type DisplayColumn } from '@/lib/runOfShow/columns';
import { anchorForSession, formatDuration } from '@/lib/runOfShow/timing';
import { sectionSpans } from '@/lib/runOfShow/sections';
import { findProblems, problemRowTones, type RunOfShowProblem } from '@/lib/runOfShow/problems';
import {
  focusStorageKey,
  linkedPeople,
  personSummary,
  readFocus,
  writeFocus,
  type LinkedPerson,
  type PersonSummary,
} from '@/lib/runOfShow/personFocus';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/utils';
import { showIdentityLabel } from '@/types';
import { ExportRunOfShowMenu } from './ExportRunOfShowMenu';
import { ShareRunOfShowButton } from './ShareRunOfShowDialog';
import { useViewerZone, useWorkspaceZone } from '@/hooks/useWorkspaceZone';
import { useRunOfShowFollow } from '@/hooks/useRunOfShowFollow';
import { isRunning, type RunOfShowLiveState } from '@/lib/runOfShow/live';
import { zoneForDate } from '@/lib/timeZones';
import { formatClockTime, formatWallClock } from '@/lib/dates';
import { ShowSpine } from './ShowSpine';
import { ProblemsCheck } from './ProblemsCheck';
import { MARK, WithMetric } from './live/WithMetric';
import { RunOfShowReadTable } from './RunOfShowReadTable';
import { UntimedText } from './TotalVsPlan';
import { FollowStatePill } from './follow/FollowStatePill';
import { FollowTabBand } from './follow/FollowTabBand';
import { toLiveRow } from './follow/followTiming';

export type RunOfShowTabDate = {
  id: string;
  /** Show date (YYYY-MM-DD); the share dialog defaults its expiry from it. */
  date?: string | null;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  duration_minutes?: number | null;
  venue?: string | null;
  show?: { program: string | null; sub_program: string | null } | null;
  city?: { time_zone?: string | null } | null;
};

/** "20:00:00" to "20:00" (or "8:00 PM") for display, in the viewer's clock. */
function clock(value: string): string {
  return formatClockTime(value);
}

/**
 * The cockpit's Run of show tab: a compact read view of the date's running order.
 * Anchors on session 1; the full editor (or full view for readers) is one click away.
 */
export function RunOfShowTab({
  showDate,
  canEdit,
  myArtistId = null,
}: {
  showDate: RunOfShowTabDate;
  canEdit: boolean;
  /** The viewing artist: the tab starts focused on them and their chip says You. Null for staff. */
  myArtistId?: string | null;
}) {
  const { t } = useTranslation('runOfShow');
  const navigate = useNavigate();
  const venueZone = zoneForDate(showDate, useWorkspaceZone());
  const viewerZone = useViewerZone();

  const anchor = anchorForSession(showDate, 1);
  const { sheetQuery, sheet, rows, view, showArtists, isStaff, booked } = useRunOfShowView({
    showDateId: showDate.id,
    anchor,
    plannedMinutes: showDate.duration_minutes ?? null,
  });
  // The tab only mounts for someone who can view, so realtime is always wanted here.
  useRunOfShowRealtime(sheet?.id ?? null, true);
  // The live show: staff over B1's realtime state, booked artists over the polled follow read.
  const { live, offsetMs } = useRunOfShowFollow({ sheetId: sheet?.id ?? null, staff: isStaff, enabled: true });
  // Share defaults are editor concerns; readers never fetch the settings here.
  const { settings } = useRunOfShowSettings({ enabled: canEdit });
  const builtinLabels = useBuiltinColumnLabels();
  // Things to check: editors only (bookings are readable to staff only).
  const problems = useMemo(
    () =>
      canEdit
        ? findProblems({ rows: view.rows, totalSeconds: view.totalSeconds, delta: view.delta, anchor, booked: isStaff ? booked : null })
        : [],
    [canEdit, isStaff, view, anchor, booked],
  );

  if (sheetQuery.isLoading) {
    return (
      <div className="space-y-2" data-testid="run-of-show-loading">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (sheetQuery.isError) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{t('tab.loadError')}</AlertDescription>
      </Alert>
    );
  }

  const href = runOfShowPath(showDate.id);
  const empty = !sheet || (rows ?? []).length === 0;

  if (empty) {
    return canEdit ? (
      <EmptyState title={t('tab.empty')} action={{ label: t('tab.openEditor'), onClick: () => navigate(href) }} />
    ) : (
      <EmptyState title={t('tab.empty')} reason={t('tab.emptyReason')} />
    );
  }

  // One resolve: the export follows the sheet; the compact table keeps the built-ins only,
  // in the sheet's order and names. A sheet showing department columns only falls back to them.
  const columns = resolveColumns(sheet, builtinLabels, showArtists);
  const builtinsOnly = columns.filter((c) => c.kind !== 'cell');
  const compact = builtinsOnly.length > 0 ? builtinsOnly : columns;
  // Live or paused: the band replaces the compact view (Decision 14); its own Open full view
  // stands in for the bottom row's open button.
  const running = live && isRunning(live) ? live : null;

  const shareAndExport = (
    <>
      {canEdit && (
        <ShareRunOfShowButton
          sheet={sheet}
          dateIso={showDate.date ?? null}
          venueZone={venueZone}
          expiryOption={settings.defaults.shareExpiry}
          sharingOn={settings.shareLinks}
        />
      )}
      {canEdit && showDate.date && (
        <ExportRunOfShowMenu
          showTitle={showIdentityLabel(showDate.show)}
          dateIso={showDate.date}
          venue={showDate.venue ?? null}
          session={anchor ? 1 : null}
          anchor={anchor}
          multipleSessions={!!(showDate.session_2 || showDate.session_3)}
          view={view}
          columns={columns}
        />
      )}
    </>
  );

  if (running) {
    return (
      <div className="space-y-3">
        <FollowTabBand
          live={running}
          rows={view.rows}
          liveRows={view.rows.map(toLiveRow)}
          columns={columns}
          showDateId={showDate.id}
          sheetId={sheet.id}
          myArtistId={myArtistId}
          plannedMinutes={showDate.duration_minutes ?? null}
          offsetMs={offsetMs}
          venueZone={venueZone}
          viewerZone={viewerZone}
        />
        {canEdit && <div className="flex flex-wrap items-center gap-2">{shareAndExport}</div>}
      </div>
    );
  }

  return (
    <TabScan
      sheetId={sheet.id}
      view={view}
      columns={compact}
      anchor={anchor}
      myArtistId={myArtistId}
      ended={live?.state === 'ended' ? live : null}
      venueZone={venueZone}
      problems={problems}
      onOpenEditor={() => navigate(href)}
      actions={
        <>
          {shareAndExport}
          <Button asChild variant={canEdit ? 'default' : 'secondary'}>
            <Link to={href}>{canEdit ? t('tab.openEditor') : t('tab.openFullView')}</Link>
          </Button>
        </>
      }
    />
  );
}

type TabView = ReturnType<typeof useRunOfShowView>['view'];

/**
 * The tab when the show is not running: a summary line with the actions, the spine, the caption
 * with the focus picker, then the read table. Focus on one person tints their rows and fades the
 * rest; the pick is kept per viewer and sheet, and a booked artist starts focused on themselves.
 */
function TabScan({
  sheetId,
  view,
  columns,
  anchor,
  myArtistId,
  ended,
  venueZone,
  problems,
  onOpenEditor,
  actions,
}: {
  sheetId: string;
  view: TabView;
  columns: DisplayColumn[];
  anchor: string | null;
  myArtistId: string | null;
  ended: RunOfShowLiveState | null;
  venueZone: string;
  /** Things to check, editors only; empty for everyone else. */
  problems: readonly RunOfShowProblem[];
  onOpenEditor: () => void;
  actions: ReactNode;
}) {
  const { t } = useTranslation('runOfShow');
  const { user } = useAuth();
  const tableRef = useRef<HTMLDivElement>(null);
  const spans = useMemo(() => sectionSpans(view.rows), [view.rows]);
  const people = useMemo(() => {
    const list = linkedPeople(view.rows);
    // A booked artist can always focus on themselves, even when their own name is not shown.
    if (myArtistId && !list.some((p) => p.artistId === myArtistId) && view.rows.some((r) => r.artists.some((a) => a.artistId === myArtistId))) {
      list.unshift({ artistId: myArtistId, name: t('artists.you') });
    }
    return list;
  }, [view.rows, myArtistId, t]);

  const storageKey = focusStorageKey(user?.id ?? null, sheetId);
  const [stored, setStored] = useState<{ key: string; value: string | null }>(() => ({ key: storageKey, value: readFocus(storageKey) }));
  const picked = stored.key === storageKey ? stored.value : readFocus(storageKey);
  const fallback = myArtistId && people.some((p) => p.artistId === myArtistId) ? myArtistId : null;
  // '' is a stored Everyone; an id no longer on the sheet falls back to the default.
  const focusId = picked === '' ? null : picked !== null && people.some((p) => p.artistId === picked) ? picked : fallback;
  const pick = (artistId: string | null) => {
    writeFocus(storageKey, artistId);
    setStored({ key: storageKey, value: artistId ?? '' });
  };
  const person = focusId ? people.find((p) => p.artistId === focusId) ?? null : null;
  const summary = useMemo(() => (focusId ? personSummary(view.rows, focusId) : null), [view.rows, focusId]);

  const jump = (rowId: string) => {
    const rows = tableRef.current?.querySelectorAll<HTMLElement>('[data-section-id], [data-row-id]') ?? [];
    const el = [...rows].find((r) => r.dataset.sectionId === rowId || r.dataset.rowId === rowId);
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const problemTones = useMemo(() => problemRowTones(problems), [problems]);

  const first = spans[0] ?? null;
  const last = spans[spans.length - 1] ?? null;
  const startClock = first?.startClock ?? null;
  const endClock = last?.endClock ?? null;
  const delta = view.delta;

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        {startClock !== null && endClock !== null && (
          <span data-testid="run-of-show-range" className="text-title-sm text-muted-foreground">
            <WithMetric
              text={t('tab.range', { start: MARK, end: MARK })}
              value={[formatWallClock(startClock), formatWallClock(endClock)]}
              className="text-title-sm font-semibold text-foreground"
            />
          </span>
        )}
        <Metric size="body" className="text-body font-semibold text-foreground">
          {formatDuration(view.totalSeconds)}
        </Metric>
        {delta === null ? (
          <span className="text-control text-muted-foreground">{t('total.noPlan')}</span>
        ) : (
          <StatusPill tone={delta.state === 'over' ? 'waiting' : 'confirmed'} dot>
            {delta.state === 'on' ? (
              t('total.on')
            ) : (
              <WithMetric
                text={t(`total.${delta.state}`, { duration: MARK })}
                value={formatDuration(delta.deltaSeconds)}
                className="text-eyebrow"
              />
            )}
          </StatusPill>
        )}
        <ProblemsCheck problems={problems} onJump={jump} personAction={{ label: t('tab.openEditor'), onClick: onOpenEditor }} />
        {ended && <FollowStatePill live={ended} currentTitle={null} venueZone={venueZone} lastRun />}
        {view.untimedCount > 0 && (
          <span className="text-control">
            <UntimedText count={view.untimedCount} />
          </span>
        )}
        <div data-testid="run-of-show-actions" className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {actions}
        </div>
      </div>
      <ShowSpine spans={spans} onJump={jump} />
      <div className="flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <p className="m-0 text-control text-muted-foreground">
          {anchor ? (
            <>
              {t('tab.sessionCaption', { session: 1 })} <Metric size="body">{clock(anchor)}</Metric>
            </>
          ) : (
            t('tab.relativeCaption')
          )}
        </p>
        {people.length > 0 && (
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2.5">
            {person && summary && (
              <p data-testid="run-of-show-focus-summary" className="m-0 text-caption text-muted-foreground">
                <FocusSummary name={person.name} summary={summary} />
              </p>
            )}
            <FocusPicker people={people} focusId={focusId} myArtistId={myArtistId} onPick={pick} />
          </div>
        )}
      </div>
      <div ref={tableRef}>
        <RunOfShowReadTable
          view={view}
          columns={columns}
          focus={focusId && summary ? { artistId: focusId, rowIds: summary.rowIds } : null}
          youArtistId={myArtistId}
          problemTones={problemTones}
        />
      </div>
    </div>
  );
}

/** "Marcus Bell · 2 rows · first at 19:53 · on for 17:00", every figure a Metric. */
function FocusSummary({ name, summary }: { name: string; summary: PersonSummary }) {
  const { t } = useTranslation('runOfShow');
  const first =
    summary.firstClock !== null
      ? { text: t('tab.focusFirstAt', { time: MARK }), value: formatWallClock(summary.firstClock) }
      : { text: t('tab.focusFirstAfter', { time: MARK }), value: formatDuration(summary.firstOffset ?? 0) };
  const text = t('tab.focusSummary', {
    name: NAME,
    rows: t('read.rows', { count: summary.count, n: MARK }),
    first: first.text,
    duration: MARK,
  });
  const [before, after = ''] = text.split(NAME);
  return (
    <>
      {before}
      <span className="font-semibold text-accent-text">{name}</span>
      <WithMetric text={after} value={[summary.count, first.value, formatDuration(summary.seconds)]} className="text-caption" />
    </>
  );
}

/** Placeholder for the name in the focus summary, split out so it can be set apart. */
const NAME = '\u0001';

/** Everyone, or one person linked on the sheet. */
function FocusPicker({
  people,
  focusId,
  myArtistId,
  onPick,
}: {
  people: LinkedPerson[];
  focusId: string | null;
  myArtistId: string | null;
  onPick: (artistId: string | null) => void;
}) {
  const { t } = useTranslation('runOfShow');
  const current = focusId ? people.find((p) => p.artistId === focusId) : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="secondary"
          aria-label={t('tab.focusLabel')}
          data-focused={current ? 'true' : undefined}
          className={cn('h-8 gap-1.5 px-2.5', current && 'border-accent-300 bg-accent-tint text-accent-text hover:bg-accent-tint')}
        >
          <UserRound aria-hidden="true" />
          <span>{current ? current.name : t('tab.everyone')}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel>{t('tab.focusLabel')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={focusId ?? ''} onValueChange={(v) => onPick(v === '' ? null : v)}>
          <DropdownMenuRadioItem value="">{t('tab.everyone')}</DropdownMenuRadioItem>
          {people.map((p) => (
            <DropdownMenuRadioItem key={p.artistId} value={p.artistId}>
              {p.name}
              {p.artistId === myArtistId && p.name !== t('artists.you') && (
                <span className="ml-1.5 text-accent-text">{t('artists.you')}</span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
