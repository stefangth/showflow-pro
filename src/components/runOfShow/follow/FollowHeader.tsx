import { formatClockIn } from '@/lib/dates';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import { zoneCity, zonesDiffer } from '@/lib/timeZones';
import { cn } from '@/lib/utils';
import { RUNNING_TONE } from '../live/useLiveClock';
import { MARK, WithMetric } from '../live/WithMetric';
import { FollowStatePill } from './FollowStatePill';
import { followTiming } from './followTiming';

/**
 * The top of a follow view, in one of the two approved artboards. Never shows a per-row
 * actual time.
 * - `tab` (the date tab): the state pill, the current title, its countdown, the pace and the
 *   actions. No end time.
 * - `page` (the public phone page and the full view): the state pill, the pace and when the
 *   show ends about, in the venue zone (plus "your time" when the viewer's zone differs). The
 *   current title is announced to screen readers only; the countdown lives in the current row.
 */
export function FollowHeader({
  variant,
  live,
  rows,
  plannedEndMs,
  nowMs,
  venueZone,
  viewerZone,
  actions,
}: {
  variant: 'tab' | 'page';
  live: RunOfShowLiveState;
  rows: LiveRow[];
  plannedEndMs: number | null;
  nowMs: number;
  venueZone: string;
  viewerZone: string;
  actions?: React.ReactNode;
}) {
  const { t } = useTranslation('runOfShow');
  const { current, remaining, projectedEnd, pace } = followTiming(live, rows, nowMs, plannedEndMs);
  const over = remaining !== null && remaining < 0;
  const tab = variant === 'tab';
  const differ = !tab && projectedEnd !== null && zonesDiffer(venueZone, viewerZone, new Date(projectedEnd));

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-control">
      {live.state === 'live' ? (
        <StatusPill tone="accent" dot>
          {t('follow.live')}
        </StatusPill>
      ) : (
        <FollowStatePill live={live} currentTitle={current?.title || null} venueZone={venueZone} />
      )}
      {live.state === 'live' && current && current.title !== '' && (
        <span
          aria-live="polite"
          className={cn(tab ? 'min-w-0 truncate text-body font-semibold text-foreground' : 'sr-only')}
        >
          {current.title}
        </span>
      )}
      {tab && remaining !== null && (
        <span className={cn('text-muted-foreground', over && TONES.risk.fg)}>
          {over ? (
            <WithMetric text={t('live.late', { duration: MARK })} value={formatDuration(-remaining)} />
          ) : (
            <WithMetric text={t('follow.left', { duration: MARK })} value={formatDuration(remaining)} />
          )}
        </span>
      )}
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
      {!tab && projectedEnd !== null && (
        <span className="text-caption text-muted-foreground">
          <WithMetric text={t('follow.endsAbout', { time: MARK })} value={formatClockIn(venueZone, new Date(projectedEnd))} />
          {differ && <> {t('live.venueTime', { city: zoneCity(venueZone) })}</>}
        </span>
      )}
      {differ && projectedEnd !== null && (
        <span className="text-caption text-muted-foreground">
          <WithMetric text={t('live.yourTime', { time: MARK })} value={formatClockIn(viewerZone, new Date(projectedEnd))} />
        </span>
      )}
      {tab && actions && <span className="ml-auto flex flex-wrap gap-2">{actions}</span>}
    </div>
  );
}
