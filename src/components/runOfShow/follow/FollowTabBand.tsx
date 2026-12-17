import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { runOfShowPath } from '@/config/app.config';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import {
  followWindow,
  plannedEndMs,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { RunOfShowReadTable } from '../RunOfShowReadTable';
import { NextMoment } from './ArtistMomentLine';
import { nextMoment } from './nextMoment';
import { FollowHeader } from './FollowHeader';
import { followRowProps } from './followTiming';
import { openRunOfShowTimer } from '../timer/openRunOfShowTimer';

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
  const next = myArtistId ? nextMoment(rows, liveRows, live, myArtistId, nowMs) : null;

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
