import { useTranslation } from 'react-i18next';

import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import { TONES } from '@/components/ui/tones';
import type { RunOfShowLiveState } from '@/lib/runOfShow/live';
import { cn } from '@/lib/utils';

/** Seconds without the caller's screen before another editor is nudged to take over. */
const ABSENT_AFTER_SECONDS = 30;
const MARK = '\u0000';

export type CallerBannerProps = {
  live: RunOfShowLiveState;
  meUserId: string;
  currentTitle: string | null;
  /** Seconds since the caller's presence dropped, null while they are present. */
  absentSeconds: number | null;
  /** True once this user was the caller during the current run. */
  wasCaller: boolean;
  onTakeOver: () => void;
};

/** What a non-caller sees: the caller dropped out (amber), or the call moved on (accent note). */
export function CallerBanner({ live, meUserId, currentTitle, absentSeconds, wasCaller, onTakeOver }: CallerBannerProps) {
  const { t } = useTranslation('runOfShow');
  if (live.state !== 'live' && live.state !== 'paused') return null;
  if (live.callerUserId === meUserId) return null;

  const name = live.callerName ?? t('live.stale.someone');

  if (absentSeconds !== null && absentSeconds >= ABSENT_AFTER_SECONDS) {
    const [before, after = ''] = t('live.callerGone', { name, seconds: MARK }).split(MARK);
    return (
      <Alert
        className={cn('flex items-center justify-between gap-3 border-transparent text-control', TONES.waiting.bg, TONES.waiting.fg)}
      >
        <p>
          {before}
          <Metric size="body">{Math.floor(absentSeconds)}</Metric>
          {after}
          {currentTitle !== null && ` ${t('live.callerGoneOn', { title: currentTitle })}`}
        </p>
        <Button size="sm" variant="outline" onClick={onTakeOver}>
          {t('live.takeOver')}
        </Button>
      </Alert>
    );
  }

  if (wasCaller) {
    return (
      <div role="status" className={cn('rounded-card px-4 py-3 text-control', TONES.accent.bg, TONES.accent.fg)}>
        {t('live.callerNow', { name })}
      </div>
    );
  }

  return null;
}
