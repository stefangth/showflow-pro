import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES, type Tone } from '@/components/ui/tones';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { LiveRpcResult } from '@/data/runOfShowLive';
import { useServerNow, type LiveAction } from '@/hooks/useRunOfShowLive';
import {
  isCallable,
  itemRemainingSeconds,
  neighbourRowId,
  plannedEndMs,
  projectedEndMs,
  running,
  type LiveRow,
  type RunOfShowLiveState,
} from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import { cn } from '@/lib/utils';

type Props = {
  showTitle: string;
  live: RunOfShowLiveState;
  rows: LiveRow[];
  cellsByRow: Map<string, Record<string, string>>;
  /** The "Show while calling" column key, or null for no notes line. */
  notesKey: string | null;
  /** The notes column's label; shown as "Label: value" when present. */
  notesLabel?: string | null;
  plannedMinutes: number | null;
  offsetMs: number;
  isCaller: boolean;
  act: (a: LiveAction) => Promise<LiveRpcResult | null>;
  pending: boolean;
  onTakeOver: () => void;
};

const MARK = '\u0000';
const NO_PLAYED: ReadonlySet<string> = new Set();

/** Wall-clock time in Europe/Berlin as HH:mm:ss (Decision 10). */
const BERLIN_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function berlinClock(ms: number): string {
  return BERLIN_CLOCK.format(new Date(ms));
}

/** A translated sentence with one figure as a Metric. */
function WithMetric({ text, value, className }: { text: string; value: string; className?: string }) {
  const [before, after = ''] = text.split(MARK);
  return (
    <>
      {before}
      <Metric size="body" className={className}>
        {value}
      </Metric>
      {after}
    </>
  );
}

const RUNNING_TONE: Record<'ahead' | 'on' | 'behind', Tone> = { ahead: 'confirmed', on: 'confirmed', behind: 'waiting' };

/** Inputs keep every key; a button or link keeps Space, its own activation key. */
function ownsKey(target: HTMLElement, key: string): boolean {
  if (target.isContentEditable || target.closest('input, textarea, select')) return true;
  return key === ' ' && !!target.closest('button, a');
}

/** The dark band shown above the sheet while it is live or paused. */
export function LiveBar({
  showTitle,
  live,
  rows,
  cellsByRow,
  notesKey,
  notesLabel,
  plannedMinutes,
  offsetMs,
  isCaller,
  act,
  pending,
  onTakeOver,
}: Props) {
  const { t } = useTranslation('runOfShow');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const now = useServerNow(offsetMs);

  const paused = live.state === 'paused';
  const current = live.currentRowId ? rows.find((r) => r.id === live.currentRowId) : undefined;
  const remaining = itemRemainingSeconds(live, rows, now);
  const nextId = current ? neighbourRowId(rows, current.id, 'next', NO_PLAYED) : null;
  const next = nextId ? rows.find((r) => r.id === nextId) : undefined;
  const hasCallable = rows.some(isCallable);
  const canNext = current ? !!nextId : hasCallable;
  const canBack = current ? !!neighbourRowId(rows, current.id, 'back', NO_PLAYED) : hasCallable;
  const notes = current && notesKey ? cellsByRow.get(current.id)?.[notesKey]?.trim() : '';

  const plannedEnd = plannedEndMs(live.plannedStartAt ? Date.parse(live.plannedStartAt) : null, plannedMinutes, rows);
  const projectedEnd = projectedEndMs(live, rows, now);
  const pace = running(projectedEnd, plannedEnd);

  const topLine = [
    showTitle,
    live.session ? t('editor.session', { n: live.session }) : null,
    live.callerName ? t('live.calledBy', { name: live.callerName }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Pending keeps the buttons focusable (aria-disabled, not disabled) so focus survives a step.
  const run = (a: LiveAction) => {
    if (!pending) void act(a);
  };
  const step = (dir: 'next' | 'back') => run({ kind: 'step', dir });
  const togglePause = () => run(paused ? { kind: 'resume' } : { kind: 'pause' });

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!isCaller || pending || e.altKey || e.ctrlKey || e.metaKey) return;
    if (ownsKey(e.target as HTMLElement, e.key)) return;
    if (e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (canNext) step('next');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (canBack) step('back');
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      togglePause();
    }
  };

  const end = async () => {
    await act({ kind: 'end' });
    setConfirmEnd(false);
  };

  const pendingStyle = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';
  const bandButton = 'h-12 border-accent-700 bg-transparent text-accent-50 hover:bg-accent-800 hover:text-accent-50';
  const over = remaining !== null && remaining < 0;
  const kbd = { kbd: <kbd className="rounded-chip border border-accent-700 px-1 font-sans text-accent-50" /> };

  return (
    <>
      <section
        aria-label={t('live.barLabel')}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="flex flex-col gap-3 bg-accent-900 px-6 py-4 text-accent-50 outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-10"
      >
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-control">
          {paused ? (
            <StatusPill tone="waiting" dot>
              {t('live.statePaused')}
            </StatusPill>
          ) : (
            <Badge variant="default" dot>
              {t('live.stateLive')}
            </Badge>
          )}
          <span className="min-w-0 text-accent-200">{topLine}</span>
          <span className="ml-auto flex flex-wrap gap-x-5 text-accent-200">
            {projectedEnd !== null && (
              <span>
                <WithMetric
                  text={t('live.projectedEnd', { time: MARK })}
                  value={berlinClock(projectedEnd)}
                  className="font-semibold text-accent-50"
                />
              </span>
            )}
            {plannedEnd !== null && (
              <span>
                <WithMetric
                  text={t('live.plannedEnd', { time: MARK })}
                  value={berlinClock(plannedEnd)}
                  className="font-semibold text-accent-50"
                />
              </span>
            )}
            <span>
              <WithMetric text={t('live.now', { time: MARK })} value={berlinClock(now)} className="font-semibold text-accent-50" />
            </span>
          </span>
        </div>

        <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex min-w-0 items-center gap-6">
            {current && remaining !== null && (
              <Metric
                className={cn(
                  'text-display font-semibold leading-none text-accent-50',
                  over && cn('rounded-control px-2', TONES.risk.bg, TONES.risk.fg),
                )}
              >
                {over ? `+${formatDuration(-remaining)}` : formatDuration(remaining)}
              </Metric>
            )}
            <div className="min-w-0">
              {current && (
                <p className="m-0 text-caption text-accent-200">
                  <WithMetric text={t('live.leftOf', { duration: MARK })} value={formatDuration(current.durationSeconds ?? 0)} />
                </p>
              )}
              <p aria-live="polite" className="m-0 truncate text-title font-semibold">
                {current ? current.title : t('live.noCurrent')}
              </p>
              {notes && (
                <p className="m-0 mt-0.5 text-control text-accent-100">
                  {notesLabel ? t('live.notesLine', { label: notesLabel, notes }) : notes}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {pace && (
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
                )}
                {next && (
                  <span className="text-control text-accent-200">
                    <WithMetric
                      text={t('live.upNext', { title: next.title, duration: MARK })}
                      value={formatDuration(next.durationSeconds ?? 0)}
                    />
                  </span>
                )}
              </div>
            </div>
          </div>

          {isCaller ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className={cn(bandButton, pendingStyle, 'w-12 px-0')}
                aria-label={t('live.back')}
                disabled={!canBack}
                aria-disabled={pending || undefined}
                onClick={() => step('back')}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                className={cn(bandButton, pendingStyle)}
                aria-disabled={pending || undefined}
                onClick={togglePause}
              >
                {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
                {paused ? t('live.resume') : t('live.pause')}
              </Button>
              <Button
                variant="outline"
                className={cn(bandButton, pendingStyle)}
                aria-disabled={pending || undefined}
                onClick={() => !pending && setConfirmEnd(true)}
              >
                {t('live.end')}
              </Button>
              <Button
                className={cn('h-14 px-7 text-title-sm font-semibold', pendingStyle)}
                disabled={!canNext}
                aria-disabled={pending || undefined}
                onClick={() => step('next')}
              >
                {t('live.next')}
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <Button variant="outline" className={bandButton} onClick={onTakeOver}>
              {t('live.takeOver')}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-accent-200">
          {isCaller && (
            <>
              <span>
                <Trans t={t} i18nKey="live.keys.next" components={kbd} />
              </span>
              <span>
                <Trans t={t} i18nKey="live.keys.back" components={kbd} />
              </span>
              <span>
                <Trans t={t} i18nKey="live.keys.pause" components={kbd} />
              </span>
            </>
          )}
          <span className="ml-auto">{t('live.editingOn')}</span>
        </div>
      </section>

      {/* Outside the section: keys pressed in the dialog must not reach the bar's shortcuts. */}
      <AlertDialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('live.endConfirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('live.endConfirm.body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('live.cancel')}</AlertDialogCancel>
            {/* A plain Button: AlertDialogAction closes on click, but we close after the call resolves. */}
            <Button variant="destructive" onClick={() => void end()} disabled={pending}>
              {t('live.end')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
