import { formatClockIn } from '@/lib/dates';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StatusPill } from '@/components/ui/status-pill';
import { Metric } from '@/components/ui/metric';
import { useServerNow } from '@/hooks/useRunOfShowLive';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import type { RunOfShowViewRow } from '@/lib/runOfShow/viewModel';
import { RUNNING_TONE } from '../live/useLiveClock';
import { MARK, WithMetric } from '../live/WithMetric';
import { FollowStatePill } from './FollowStatePill';
import { YouTag } from './FollowCards';
import { followTiming } from './followTiming';
import { upNext, yourNext } from './upcoming';

/**
 * The top of the phone follow view for a booked artist (UX audit item 5, built as mocked): a dark
 * band that stays at the top while the cards scroll under it. The state and where it plays, the
 * current row's countdown and title (tagged You on the viewer's row), its progress, and what is
 * up next, with the viewer's own next row on the right. A last line holds whether it runs ahead
 * or behind plan, when it ends about and Open timer (added on Stefan's call, 2026-12-21). Ticks
 * once a second on its own.
 */
export function PhoneFollowBand({
  live,
  rows,
  liveRows,
  myArtistId,
  offsetMs,
  venueZone,
  context,
  plannedEndMs,
  onOpenTimer,
}: {
  live: RunOfShowLiveState;
  rows: RunOfShowViewRow[];
  liveRows: LiveRow[];
  myArtistId: string | null;
  offsetMs: number;
  venueZone: string;
  /** Where it plays: the title and venue, joined with a middle dot. */
  context: string;
  /** The planned end, for the ahead or behind pill. */
  plannedEndMs: number | null;
  /** Opens the speaker timer; the button is left out without it. */
  onOpenTimer?: () => void;
}) {
  const { t } = useTranslation('runOfShow');
  const nowMs = useServerNow(offsetMs, 1000);
  const { current, remaining, progress, pace, projectedEnd } = followTiming(live, liveRows, nowMs, plannedEndMs);
  const mine = !!myArtistId && !!current && rows.some((r) => r.id === current.id && r.artists.some((a) => a.artistId === myArtistId));
  const next = upNext(live, liveRows, nowMs);
  const yours = myArtistId ? yourNext(rows, live, liveRows, myArtistId, nowMs) : null;
  const over = remaining !== null && remaining < 0;

  return (
    // The before layer paints over the page padding above the stuck band, so cards that scroll
    // under it never peek out above it (the same trick as the editor's live bar).
    <section
      aria-label={t('follow.bandLabel')}
      data-testid="phone-follow-band"
      className="sticky top-0 z-30 flex flex-col gap-2.5 rounded-card bg-accent-900 px-4 pb-3.5 pt-3 text-accent-50 before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-background"
    >
      <div className="flex min-w-0 items-center gap-2 text-caption text-accent-200">
        {live.state === 'live' ? (
          <Badge variant="default" className="shrink-0 gap-1.5 hover:bg-primary">
            <span aria-hidden="true" className="size-1.5 rounded-chip bg-primary-foreground" />
            {t('follow.live')}
          </Badge>
        ) : (
          <FollowStatePill live={live} currentTitle={null} venueZone={venueZone} />
        )}
        <span className="min-w-0 truncate">{context}</span>
      </div>
      {current && (
        <div className="flex items-end gap-3">
          {remaining !== null && (
            <Metric className="text-display-sm font-semibold leading-none">
              {over ? `+${formatDuration(-remaining)}` : formatDuration(remaining)}
            </Metric>
          )}
          <span className="flex min-w-0 flex-col pb-0.5">
            <span className="text-caption text-accent-200">
              {remaining === null ? t('live.chipNow') : over ? t('follow.overNow') : t('follow.leftNow')}
            </span>
            <span aria-live="polite" className="truncate text-lead font-semibold">
              {current.title}
            </span>
          </span>
          {mine && (
            <span className="mb-1 ml-auto">
              <YouTag />
            </span>
          )}
        </div>
      )}
      {current && remaining !== null && (
        <span aria-hidden="true" className="h-1 overflow-hidden rounded-pill bg-accent-700">
          <span className="block h-1 bg-accent-300" style={{ width: `${Math.round(progress * 100)}%` }} />
        </span>
      )}
      {(next || yours) && (
        <div className="flex flex-wrap gap-x-2 gap-y-1 text-control text-accent-100">
          {next && (
            <span className="flex min-w-0 gap-2">
              <span className="text-accent-200">{t('live.chipNext')}</span>
              <Metric size="body" className="font-semibold">
                {formatClockIn(venueZone, new Date(next.at))}
              </Metric>
              <span className="truncate">{next.title}</span>
            </span>
          )}
          {yours && (
            <span className="ml-auto text-accent-200">
              {t('follow.yourNext')}{' '}
              <Metric size="body" className="font-semibold text-accent-50">
                {formatClockIn(venueZone, new Date(yours.at))}
              </Metric>{' '}
              <span className="text-accent-100">{yours.title}</span>
            </span>
          )}
        </div>
      )}
      {(pace || projectedEnd !== null || onOpenTimer) && (
        <div data-testid="phone-follow-pace" className="flex flex-wrap items-center gap-2 border-t border-accent-700 pt-2.5 text-caption text-accent-200">
          {pace && (
            <StatusPill tone={RUNNING_TONE[pace.state]}>
              {pace.state === 'on' ? (
                t('live.running.on')
              ) : (
                <WithMetric
                  text={t(`live.running.${pace.state}`, { duration: MARK })}
                  value={formatDuration(pace.seconds)}
                  className="text-eyebrow"
                />
              )}
            </StatusPill>
          )}
          {projectedEnd !== null && (
            <span>
              <WithMetric text={t('follow.endsAbout', { time: MARK })} value={formatClockIn(venueZone, new Date(projectedEnd))} />
            </span>
          )}
          {onOpenTimer && (
            <Button type="button" variant="secondary" size="sm" className="ml-auto" onClick={onOpenTimer}>
              {t('follow.openTimer')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
