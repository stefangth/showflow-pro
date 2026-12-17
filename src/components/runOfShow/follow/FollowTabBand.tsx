import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { runOfShowPath, runOfShowTimerPath } from '@/config/app.config';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import {
  followWindow,
  plannedEndMs,
  projectedStartMs,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';
import { myMoments } from '@/lib/runOfShow/myMoments';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { clockIn, zonesDiffer } from '@/lib/timeZones';
import { MARK, WithMetric } from '../live/WithMetric';
import { RunOfShowReadTable } from '../RunOfShowReadTable';
import { FollowHeader } from './FollowHeader';
import { followRowProps } from './followTiming';

/** Placeholder for the row title inside the next moment sentence. */
const TITLE_MARK = '\u0001';

/** Opens the in-app timer in its own named window (Decision 16). */
function openRunOfShowTimer(showDateId: string, sheetId: string) {
  window.open(runOfShowTimerPath(showDateId), `run-of-show-timer-${sheetId}`, 'noopener');
}

/**
 * The date tab while the show is live or paused (Decision 14): the band with the state, the
 * current title, its time left, the pace and the two actions; the window of the last done row,
 * the current row and the next two callable rows in every visible column; and for a booked
 * artist their next moment at its projected start (Decision 15). The clock ticks here, so only
 * the band re-renders each second.
 */
export function FollowTabBand({
  live,
  rows,
  liveRows,
  columns,
  showDateId,
  sheetId,
  myArtistId,
  plannedMinutes,
  offsetMs,
  venueZone,
  viewerZone,
}: {
  live: RunOfShowLiveState;
  rows: RunOfShowViewRow[];
  liveRows: LiveRow[];
  columns: DisplayColumn[];
  showDateId: string;
  sheetId: string;
  myArtistId: string | null;
  plannedMinutes: number | null;
  offsetMs: number;
  venueZone: string;
  viewerZone: string;
}) {
  const { t } = useTranslation('runOfShow');
  const nowMs = useServerNow(offsetMs, 1000);
  const plannedEnd = plannedEndMs(live.plannedStartAt ? Date.parse(live.plannedStartAt) : null, plannedMinutes, liveRows);
  const windowIds = new Set(followWindow(liveRows, live.currentRowId));
  const windowRows = rows.filter((r) => windowIds.has(r.id));
  const follow = { ...followRowProps(live, liveRows, nowMs), currentStyle: 'highlight' as const };

  // The viewer's next row at or after the current one, at its projected start.
  let next: { title: string; at: number } | null = null;
  if (myArtistId) {
    for (const m of myMoments(rows, myArtistId)) {
      const at = projectedStartMs(live, liveRows, m.rowId, nowMs);
      if (at !== null) {
        next = { title: m.title, at };
        break;
      }
    }
  }

  return (
    <section aria-label={t('follow.live')} className="overflow-hidden rounded-card border border-border bg-card">
      <div className="border-b border-border bg-accent-tint px-4 py-3">
        <FollowHeader
          variant="tab"
          live={live}
          rows={liveRows}
          plannedEndMs={plannedEnd}
          nowMs={nowMs}
          venueZone={venueZone}
          viewerZone={viewerZone}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => openRunOfShowTimer(showDateId, sheetId)}>
                {t('follow.openTimer')}
              </Button>
              <Button asChild variant="secondary">
                <Link to={runOfShowPath(showDateId)}>{t('follow.openFullView')}</Link>
              </Button>
            </>
          }
        />
      </div>
      <div className="py-1.5">
        <RunOfShowReadTable view={{ rows: windowRows }} columns={columns} follow={follow} hideHeader />
      </div>
      {next && (
        <p className="m-0 border-t border-border bg-well-tint px-4 py-2.5 text-control text-muted-foreground">
          <NextMoment title={next.title} at={next.at} venueZone={venueZone} viewerZone={viewerZone} />
        </p>
      )}
    </section>
  );
}

/** "Your next moment: Finale and bows at about 21:43", plus the viewer's clock when the zones differ. */
function NextMoment({ title, at, venueZone, viewerZone }: { title: string; at: number; venueZone: string; viewerZone: string }) {
  const { t } = useTranslation('runOfShow');
  const when = new Date(at);
  const parts = t('follow.nextMoment', { title: TITLE_MARK, time: MARK }).split(TITLE_MARK);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <WithMetric text={part} value={clockIn(venueZone, when)} className="font-medium text-foreground" />
          {i < parts.length - 1 && <span className="font-medium text-foreground">{title}</span>}
        </Fragment>
      ))}
      {zonesDiffer(venueZone, viewerZone, when) && (
        <>
          {' '}
          <WithMetric text={t('live.yourTime', { time: MARK })} value={clockIn(viewerZone, when)} />
        </>
      )}
    </>
  );
}
