import { formatClockIn } from '@/lib/dates';
import { useTranslation } from 'react-i18next';
import { Pause } from 'lucide-react';
import { StatusPill } from '@/components/ui/status-pill';
import type { RunOfShowLiveState } from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import { MARK, WithMetric } from '../live/WithMetric';

/**
 * The paused and ended states of a follow view. Paused names the row in the waiting tone; ended
 * gives the end clock in the venue zone and the show's length, neutral. Nothing while idle or live.
 */
export function FollowStatePill({
  live,
  currentTitle,
  venueZone,
  lastRun = false,
}: {
  live: RunOfShowLiveState;
  currentTitle: string | null;
  venueZone: string;
  /** Ended, said as the last run ("Last run ended 12:49 · ran 0:43"): the date tab's summary line. */
  lastRun?: boolean;
}) {
  const { t } = useTranslation('runOfShow');

  if (live.state === 'paused') {
    return (
      <StatusPill tone="waiting">
        <Pause aria-hidden="true" className="size-3" />
        {currentTitle ? t('follow.pausedAt', { title: currentTitle }) : t('live.statePaused')}
      </StatusPill>
    );
  }

  if (live.state === 'ended') {
    if (!live.endedAt || !live.showStartedAt)
      return <StatusPill tone="neutral">{lastRun ? t('tab.lastRunPlain') : t('follow.endedPlain')}</StatusPill>;
    const ended = Date.parse(live.endedAt);
    const length = Math.max(0, Math.floor((ended - Date.parse(live.showStartedAt)) / 1000));
    return (
      <StatusPill tone="neutral">
        <span>
          <WithMetric
            text={t(lastRun ? 'tab.lastRun' : 'follow.ended', { time: MARK, duration: MARK })}
            value={[formatClockIn(venueZone, new Date(ended)), formatDuration(length)]}
            className="text-eyebrow"
          />
        </span>
      </StatusPill>
    );
  }

  return null;
}
