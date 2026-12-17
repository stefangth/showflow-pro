import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import { Progress } from '@/components/ui/progress';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import type { LiveAction } from '@/hooks/useRunOfShowLive';
import { formatDuration } from '@/lib/runOfShow/timing';
import { cn } from '@/lib/utils';
import { EndShowDialog } from './EndShowDialog';
import type { LiveBarProps } from './LiveBar';
import { RUNNING_TONE, useLiveClock, venueClock } from './useLiveClock';
import { zoneCity, zonesDiffer } from '@/lib/timeZones';
import { MARK, WithMetric } from './WithMetric';

export type CallerPhoneProps = Omit<LiveBarProps, 'onTakeOver' | 'isCaller'> & {
  onViewSheet: () => void;
  /** Display names of the artists on each row. Absent or empty: no artists line. */
  artistsByRow?: Map<string, string[]>;
};

/** The show caller's full-screen layout on a phone. The page shows it only to the caller. */
export function CallerPhone({
  showTitle,
  live,
  rows,
  cellsByRow,
  notesKey,
  notesLabel,
  plannedMinutes,
  offsetMs,
  act,
  pending,
  onViewSheet,
  artistsByRow,
  venueZone,
  viewerZone,
}: CallerPhoneProps) {
  const { t } = useTranslation('runOfShow');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { now, paused, current, remaining, elapsed, next, canNext, canBack, projectedEnd, pace } = useLiveClock({
    live,
    rows,
    plannedMinutes,
    offsetMs,
  });

  const notesOf = (rowId: string) => (notesKey ? cellsByRow.get(rowId)?.[notesKey]?.trim() ?? '' : '');
  const notes = current ? notesOf(current.id) : '';
  const nextNotes = next ? notesOf(next.id) : '';
  const artists = current ? (artistsByRow?.get(current.id) ?? []).filter(Boolean) : [];
  const planned = current?.durationSeconds ?? 0;
  const progress = planned > 0 ? Math.min(100, Math.max(0, Math.round((elapsed / planned) * 100))) : 0;
  const over = remaining !== null && remaining < 0;

  // Pending keeps the buttons focusable (aria-disabled, not disabled) so focus survives a step.
  const run = (a: LiveAction) => {
    if (!pending) void act(a);
  };
  const step = (dir: 'next' | 'back') => run({ kind: 'step', dir });
  const togglePause = () => run(paused ? { kind: 'resume' } : { kind: 'pause' });

  const end = async () => {
    await act({ kind: 'end' });
    setConfirmEnd(false);
  };

  const pendingStyle = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';
  const outlineButton = 'h-14 border-accent-700 bg-transparent text-accent-50 hover:bg-accent-800 hover:text-accent-50';
  const secondaryButton = 'h-11 border-accent-700 bg-accent-800 text-control text-accent-50 shadow-none hover:bg-accent-700 hover:text-accent-50 active:bg-accent-700';
  const card = 'rounded-card bg-accent-800';
  const label = 'm-0 text-caption text-accent-200';

  return (
    <>
      <section
        aria-label={t('live.barLabel')}
        className="flex min-h-dvh flex-col gap-4 bg-accent-900 px-5 pb-6 pt-5 text-accent-50"
      >
        <div className="flex items-center gap-2.5">
          {paused ? (
            <StatusPill tone="waiting" dot>
              {t('live.statePaused')}
            </StatusPill>
          ) : (
            <Badge variant="default" dot>
              {t('live.stateLive')}
            </Badge>
          )}
          <span className="min-w-0 truncate text-control text-accent-200">{showTitle}</span>
          <Metric size="body" className="ml-auto text-body font-semibold">
            {venueClock(now, venueZone)}
          </Metric>
          {zonesDiffer(venueZone, viewerZone, new Date(now)) && (
            <span className="text-xs text-accent-200">{t('live.venueTime', { city: zoneCity(venueZone) })}</span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className={cn(card, 'px-3 py-2.5')}>
            <p className={label}>{t('live.phone.running')}</p>
            {pace && (
              <div className="mt-1">
                <StatusPill tone={RUNNING_TONE[pace.state]} dot>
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
              </div>
            )}
          </div>
          <div className={cn(card, 'px-3 py-2.5')}>
            <p className={label}>{t('live.phone.projectedEnd')}</p>
            {projectedEnd !== null && (
              <Metric className="mt-0.5 block text-title-sm font-semibold">{venueClock(projectedEnd, venueZone)}</Metric>
            )}
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center gap-2">
          <p className="m-0 text-control text-accent-200">{t('live.chipNow')}</p>
          <p aria-live="polite" className="m-0 text-display-sm font-semibold leading-tight">
            {current ? current.title : t('live.noCurrent')}
          </p>
          {artists.length > 0 && <p className="m-0 text-body text-accent-200">{artists.join(', ')}</p>}
          {notes && (
            <div className={cn(card, 'mt-1 px-3 py-2')}>
              <p className={label}>{notesLabel || t('live.notesFallback')}</p>
              <p className="m-0 text-lead font-medium">{notes}</p>
            </div>
          )}
          {current && remaining !== null && (
            <>
              <Metric
                className={cn(
                  'mt-1.5 self-start text-display font-semibold leading-none text-accent-50',
                  over && cn('rounded-control px-2', TONES.risk.bg, TONES.risk.fg),
                )}
              >
                {over ? `+${formatDuration(-remaining)}` : formatDuration(remaining)}
              </Metric>
              {/* The primitive keeps `value` for the bar and does not pass it to Radix, so the value is named here. */}
              <Progress
                value={progress}
                aria-valuenow={progress}
                aria-label={t('live.chipNow')}
                className="h-1.5 bg-accent-800"
              />
              <p className="m-0 text-control text-accent-200">
                <WithMetric
                  text={t('live.phone.leftOfStarted', { duration: MARK, time: MARK })}
                  value={[
                    formatDuration(planned),
                    live.currentStartedAt ? venueClock(Date.parse(live.currentStartedAt), venueZone) : '',
                  ]}
                />
              </p>
            </>
          )}
        </div>

        {next && (
          <div className={cn(card, 'flex items-center gap-3 px-3.5 py-3')}>
            <div className="min-w-0 flex-1">
              <p className={label}>{t('live.chipNext')}</p>
              <p className="m-0 truncate text-lead font-semibold">{next.title}</p>
              {nextNotes && <p className={cn(label, 'truncate')}>{nextNotes}</p>}
            </div>
            <Metric size="body" className="text-body font-semibold">
              {formatDuration(next.durationSeconds ?? 0)}
            </Metric>
          </div>
        )}

        <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-2">
          <Button
            variant="outline"
            className={cn(outlineButton, pendingStyle, 'w-14 px-0')}
            aria-label={t('live.back')}
            disabled={!canBack}
            aria-disabled={pending || undefined}
            onClick={() => step('back')}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            className={cn(outlineButton, pendingStyle, 'w-14 px-0')}
            aria-label={paused ? t('live.resume') : t('live.pause')}
            aria-disabled={pending || undefined}
            onClick={togglePause}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
          </Button>
          <Button
            className={cn('h-14 text-title-sm font-semibold', pendingStyle)}
            disabled={!canNext}
            aria-disabled={pending || undefined}
            onClick={() => step('next')}
          >
            {t('live.next')}
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>

        <div className="flex justify-between">
          <Button variant="secondary" className={secondaryButton} onClick={onViewSheet}>
            {t('live.phone.viewSheet')}
          </Button>
          <Button
            variant="secondary"
            className={cn(secondaryButton, pendingStyle)}
            aria-disabled={pending || undefined}
            onClick={() => !pending && setConfirmEnd(true)}
          >
            {t('live.end')}
          </Button>
        </div>
      </section>

      <EndShowDialog open={confirmEnd} onOpenChange={setConfirmEnd} pending={pending} onConfirm={() => void end()} />
    </>
  );
}
