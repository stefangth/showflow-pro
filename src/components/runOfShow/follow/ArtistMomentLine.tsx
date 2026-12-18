import { formatClockIn, formatWallClock } from '@/lib/dates';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { wholeMinutes, type MyMoment } from '@/lib/runOfShow/myMoments';
import { nextMoment } from './nextMoment';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { zonesDiffer } from '@/lib/timeZones';
import { MARK, WithMetric } from '../live/WithMetric';

/** Placeholder for the row title inside a moment sentence. */
const TITLE_MARK = '\u0001';

/** "Your next moment: Finale and bows at about 21:43", plus the viewer's clock when the zones differ. */
export function NextMoment({ title, at, venueZone, viewerZone }: { title: string; at: number; venueZone: string; viewerZone: string }) {
  const { t } = useTranslation('runOfShow');
  const when = new Date(at);
  const parts = t('follow.nextMoment', { title: TITLE_MARK, time: MARK }).split(TITLE_MARK);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <WithMetric text={part} value={formatClockIn(venueZone, when)} className="font-medium text-foreground" />
          {i < parts.length - 1 && <span className="font-medium text-foreground">{title}</span>}
        </Fragment>
      ))}
      {zonesDiffer(venueZone, viewerZone, when) && (
        <>
          {' '}
          <WithMetric text={t('live.yourTime', { time: MARK })} value={formatClockIn(viewerZone, when)} />
        </>
      )}
    </>
  );
}

/** The line's frame: an accent dot, the sentence, and an action on the right. */
function MomentFrame({ children, action, testId }: { children: React.ReactNode; action: React.ReactNode; testId: string }) {
  return (
    <div
      data-testid={testId}
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-border bg-card px-4 py-2.5 text-control"
    >
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-pill bg-primary" />
      <p className="m-0 min-w-0 flex-1 text-muted-foreground">{children}</p>
      {action}
    </div>
  );
}

/**
 * The full view while live, for a booked artist: their next moment at its projected start and
 * Open timer. Nothing once all their rows are done. Ticks once a second on its own.
 */
export function ArtistNextMomentLine({
  live,
  rows,
  liveRows,
  myArtistId,
  offsetMs,
  venueZone,
  viewerZone,
  onOpenTimer,
}: {
  live: RunOfShowLiveState;
  rows: RunOfShowViewRow[];
  liveRows: LiveRow[];
  myArtistId: string;
  offsetMs: number;
  venueZone: string;
  viewerZone: string;
  onOpenTimer: () => void;
}) {
  const { t } = useTranslation('runOfShow');
  const nowMs = useServerNow(offsetMs, 1000);
  const next = nextMoment(rows, liveRows, live, myArtistId, nowMs);
  if (!next) return null;
  return (
    <MomentFrame
      testId="artist-next-moment"
      action={
        <Button type="button" variant="secondary" size="sm" onClick={onOpenTimer}>
          {t('follow.openTimer')}
        </Button>
      }
    >
      <NextMoment title={next.title} at={next.at} venueZone={venueZone} viewerZone={viewerZone} />
    </MomentFrame>
  );
}

/** The first moment's time: its clock, or "+12 min" from the start when the date has no session time. */
function momentTime(m: MyMoment, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return m.startClock !== null ? formatWallClock(m.startClock) : t('tab.momentOffset', { minutes: wholeMinutes(m.offsetSeconds) });
}

/**
 * The full view before the show, for a booked artist: when they are on first and how many more
 * times, with a switch that narrows the sheet to their own rows.
 */
export function ArtistFirstMomentLine({
  moments,
  onlyMine,
  onToggle,
}: {
  moments: MyMoment[];
  onlyMine: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('runOfShow');
  const first = moments[0];
  if (!first) return null;
  const more = moments.length - 1;
  const text =
    more === 0
      ? t('follow.firstMomentOnly', { title: TITLE_MARK, time: MARK })
      : t('follow.firstMoment', { title: TITLE_MARK, time: MARK, count: more });
  const parts = text.split(TITLE_MARK);
  return (
    <MomentFrame
      testId="artist-first-moment"
      action={
        <Button type="button" variant="secondary" size="sm" aria-pressed={onlyMine} onClick={onToggle}>
          {onlyMine ? t('follow.allRows') : t('follow.onlyMyRows')}
        </Button>
      }
    >
      {parts.map((part, i) => (
        <Fragment key={i}>
          <WithMetric text={part} value={momentTime(first, t)} className="font-medium text-foreground" />
          {i < parts.length - 1 && <span className="font-medium text-foreground">{first.title}</span>}
        </Fragment>
      ))}
    </MomentFrame>
  );
}

