import { formatClockIn } from '@/lib/dates';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Metric } from '@/components/ui/metric';
import { Progress } from '@/components/ui/progress';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES, type Tone } from '@/components/ui/tones';
import { formatTimerClock, type TimerFace, type TimerPhase } from '@/lib/runOfShow/timer';
import { formatDuration } from '@/lib/runOfShow/timing';
import { zoneCity, zonesDiffer } from '@/lib/timeZones';
import { cn } from '@/lib/utils';
import { MARK, WithMetric } from '../live/WithMetric';
import { RUNNING_TONE, venueClock } from '../live/useLiveClock';

/** Placeholder for the next title inside "Next: {{title}}". */
const TITLE_MARK = '\u0001';

/** The tag's tone per phase; running has no tag. Amber is waiting, red is risk (Decision 17). */
const TAG_TONE: Record<Exclude<TimerPhase, 'running'>, Tone> = {
  lastMinute: 'waiting',
  over: 'risk',
  paused: 'waiting',
  before: 'accent',
  idle: 'neutral',
  ended: 'neutral',
};

/** Phases whose countdown and ring take the tag's tone. */
const RINGED: ReadonlySet<TimerPhase> = new Set(['lastMinute', 'over']);

export type SpeakerTimerProps = {
  showTitle: string;
  face: TimerFace;
  /** Server-corrected now, for the venue clock. */
  nowMs: number;
  /** The date's zone: every clock on the timer reads it. */
  venueZone: string;
  /** The viewer's zone; when it differs the timer names the venue zone and adds "your time". */
  viewerZone: string;
  /** A poll or the realtime channel failed after a good read (approval item A). */
  reconnecting?: boolean;
};

/**
 * The full-screen speaker timer (Timer.dc.html): show name and venue clock on top, the current
 * title and its countdown in the middle, the next title and the pace below. One component for
 * the in-app timer page and the timer share link. The countdown is not announced (role timer).
 */
export function SpeakerTimer({ showTitle, face, nowMs, venueZone, viewerZone, reconnecting = false }: SpeakerTimerProps) {
  const { t } = useTranslation('runOfShow');
  const differ = zonesDiffer(venueZone, viewerZone, new Date(nowMs));
  const tone = face.phase === 'running' ? null : TAG_TONE[face.phase];
  const ringed = RINGED.has(face.phase) && tone ? tone : null;

  const atClock = (ms: number, text: string) => (
    <>
      <WithMetric text={text} value={formatClockIn(venueZone, new Date(ms))} />
      {differ && (
        <>
          {' '}
          <WithMetric text={t('live.yourTime', { time: MARK })} value={formatClockIn(viewerZone, new Date(ms))} />
        </>
      )}
    </>
  );

  let tag: React.ReactNode = null;
  if (face.phase === 'lastMinute') tag = t('timer.wrapUp');
  else if (face.phase === 'over') tag = t('timer.overTime');
  else if (face.phase === 'paused') tag = t('timer.paused');
  else if (face.phase === 'idle') tag = t('timer.notLive');
  else if (face.phase === 'ended') tag = t('timer.ended');
  else if (face.phase === 'before' && face.startsAtMs !== null) tag = atClock(face.startsAtMs, t('timer.startsAt', { time: MARK }));

  // Ended (approval item C): the big clock is the time the show ended, in the venue zone.
  const clock =
    face.phase === 'ended'
      ? face.endedAtMs !== null
        ? formatClockIn(venueZone, new Date(face.endedAtMs))
        : null
      : formatTimerClock(face);
  const clockTone =
    face.phase === 'paused' || face.phase === 'ended'
      ? 'text-accent-200'
      : ringed
        ? TONES[ringed].fg
        : 'text-accent-50';

  let foot: React.ReactNode = null;
  if (face.phase === 'paused') foot = t('timer.waiting');
  else if (face.phase === 'before') foot = t('timer.countingDown');
  else if (face.nextTitle && face.phase !== 'idle' && face.phase !== 'ended') {
    const parts = t('timer.next', { title: TITLE_MARK }).split(TITLE_MARK);
    foot = parts.map((part, i) => (
      <Fragment key={i}>
        {part}
        {i < parts.length - 1 && <span className="text-accent-50">{face.nextTitle}</span>}
      </Fragment>
    ));
  }
  const pace = face.phase !== 'paused' ? face.pace : null;

  return (
    <section
      role="timer"
      aria-label={t('timer.label')}
      data-phase={face.phase}
      className={cn(
        'flex min-h-dvh flex-col bg-accent-900 px-6 py-6 text-accent-50 md:px-10 md:py-8',
        ringed && cn('ring-4 ring-inset', TONES[ringed].ring),
      )}
    >
      <div className="flex flex-wrap items-center gap-3 text-lead text-accent-200">
        {tone && tag && (
          <StatusPill tone={tone} dot>
            {tag}
          </StatusPill>
        )}
        {reconnecting && <StatusPill tone="neutral">{t('follow.reconnecting')}</StatusPill>}
        <span className="min-w-0 truncate">{showTitle}</span>
        <span className="ml-auto flex flex-wrap gap-x-4">
          <span>
            <Metric className="text-lead text-accent-50">{venueClock(nowMs, venueZone)}</Metric>
            {differ && <> {t('live.venueTime', { city: zoneCity(venueZone) })}</>}
          </span>
          {differ && (
            <span>
              <WithMetric
                text={t('live.yourTime', { time: MARK })}
                value={formatClockIn(viewerZone, new Date(nowMs), true)}
                className="text-lead text-accent-50"
              />
            </span>
          )}
        </span>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
        {face.title && <p className="m-0 max-w-full break-words text-display font-semibold">{face.title}</p>}
        {clock && (
          <Metric size="timer" className={cn('font-semibold leading-none', clockTone)}>
            {clock}
          </Metric>
        )}
        {face.phase === 'ended' && face.endedAtMs !== null && differ && (
          <p className="m-0 text-lead text-accent-200">
            <WithMetric text={t('live.yourTime', { time: MARK })} value={formatClockIn(viewerZone, new Date(face.endedAtMs))} />
          </p>
        )}
        {face.progress !== null && (
          <Progress
            value={Math.round(face.progress * 100)}
            // The primitive does not hand `value` to its root, so the bar states it itself.
            aria-valuenow={Math.round(face.progress * 100)}
            aria-label={t('timer.progress')}
            className="mt-3 h-2 w-3/5 bg-accent-800"
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-title-sm text-accent-200">
        {foot && <span className="min-w-0">{foot}</span>}
        {pace && (
          <span className="ml-auto">
            <StatusPill tone={RUNNING_TONE[pace.state]} dot>
              {pace.state === 'on' ? (
                t('live.running.on')
              ) : (
                <WithMetric text={t(`live.running.${pace.state}`, { duration: MARK })} value={formatDuration(pace.seconds)} />
              )}
            </StatusPill>
          </span>
        )}
      </div>
    </section>
  );
}
