import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Metric } from '@/components/ui/metric';
import { Skeleton } from '@/components/ui/skeleton';
import { runOfShowPath } from '@/config/app.config';
import { useRunOfShowView } from '@/hooks/useRunOfShowView';
import { useRunOfShowRealtime } from '@/hooks/useRunOfShowRealtime';
import { useRunOfShowSettings } from '@/hooks/useRunOfShowSettings';
import { useBuiltinColumnLabels } from '@/hooks/useBuiltinColumnLabels';
import { resolveColumns } from '@/lib/runOfShow/columns';
import { anchorForSession } from '@/lib/runOfShow/timing';
import { myMoments, wholeMinutes } from '@/lib/runOfShow/myMoments';
import { Eyebrow } from '@/components/ui/eyebrow';
import { showIdentityLabel } from '@/types';
import { ExportRunOfShowMenu } from './ExportRunOfShowMenu';
import { ShareRunOfShowButton } from './ShareRunOfShowDialog';
import { useViewerZone, useWorkspaceZone } from '@/hooks/useWorkspaceZone';
import { useRunOfShowFollow } from '@/hooks/useRunOfShowFollow';
import { isRunning } from '@/lib/runOfShow/live';
import { zoneForDate } from '@/lib/timeZones';
import { formatClockTime, formatWallClock } from '@/lib/dates';
import { RunOfShowReadTable } from './RunOfShowReadTable';
import { TotalVsPlan } from './TotalVsPlan';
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
  /** The viewing artist: their own rows are listed first as "Your moments". Null for staff. */
  myArtistId?: string | null;
}) {
  const { t } = useTranslation('runOfShow');
  const navigate = useNavigate();
  const venueZone = zoneForDate(showDate, useWorkspaceZone());
  const viewerZone = useViewerZone();

  const anchor = anchorForSession(showDate, 1);
  const { sheetQuery, sheet, rows, view, showArtists, isStaff } = useRunOfShowView({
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

  const moments = myArtistId ? myMoments(view.rows, myArtistId) : [];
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
    <div className="space-y-3">
      {live?.state === 'ended' && (
        <FollowStatePill live={live} currentTitle={null} venueZone={venueZone} />
      )}
      {moments.length > 0 && (
        <section aria-labelledby="run-of-show-your-moments" className="rounded-card bg-accent-tint px-4 py-3">
          <Eyebrow tone="accent">
            <span id="run-of-show-your-moments">{t('tab.yourMoments')}</span>
          </Eyebrow>
          <ol role="list" className="m-0 mt-1.5 flex list-none flex-col p-0 text-control">
            {moments.map((m) => (
              <li key={m.rowId} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-3 py-1">
                <span className="min-w-12 font-semibold text-accent-text">
                  {m.startClock ? (
                    <Metric size="body">{formatWallClock(m.startClock)}</Metric>
                  ) : (
                    <OffsetText minutes={wholeMinutes(m.offsetSeconds)} />
                  )}
                </span>
                <span className="min-w-0 font-medium">{m.title}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <TotalVsPlan totalSeconds={view.totalSeconds} delta={view.delta} untimedCount={view.untimedCount} />
      <p className="m-0 text-control text-muted-foreground">
        {anchor ? (
          <>
            {t('tab.sessionCaption', { session: 1 })} <Metric size="body">{clock(anchor)}</Metric>
          </>
        ) : (
          t('tab.relativeCaption')
        )}
      </p>
      <RunOfShowReadTable view={view} columns={compact} />
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant={canEdit ? 'default' : 'secondary'}>
          <Link to={href}>{canEdit ? t('tab.openEditor') : t('tab.openFullView')}</Link>
        </Button>
        {shareAndExport}
      </div>
    </div>
  );
}

/** "+12 min" from the start, the number a Metric. */
function OffsetText({ minutes }: { minutes: number }) {
  const { t } = useTranslation('runOfShow');
  const [before, after = ''] = t('tab.momentOffset', { minutes: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{minutes}</Metric>
      {after}
    </>
  );
}
