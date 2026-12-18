import { formatClockIn } from '@/lib/dates';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import type { LiveRpcResult } from '@/data/runOfShowLive';
import type { LiveAction } from '@/hooks/useRunOfShowLive';
import type { LiveRow, RunOfShowLiveState } from '@/lib/runOfShow/live';
import { formatDuration } from '@/lib/runOfShow/timing';
import { cn } from '@/lib/utils';
import { EndShowDialog } from './EndShowDialog';
import { RUNNING_TONE, useLiveClock, venueClock } from './useLiveClock';
import { zoneCity, zonesDiffer } from '@/lib/timeZones';
import { MARK, WithMetric } from './WithMetric';

export type LiveBarProps = {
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
  /** The date's zone (city, else workspace): every clock on the bar reads it. */
  venueZone: string;
  /** The viewer's zone. When its clock differs, the bar names the venue zone and adds "your time". */
  viewerZone: string;
  /** Opens the speaker timer in its own window; the button shows only when given. */
  onOpenTimer?: () => void;
};

/**
 * The live keys work anywhere on the page, the grid included, except where something else
 * owns the key: inputs keep every key, an open menu, list or dialog keeps its own keys, and a
 * button or link keeps Space, its own activation key. The grid moves between cells with Up,
 * Down and Tab only, none of them a live key. Radix portals menus and lists to body, so the
 * ancestry check finds them; any other widget that handles a key itself calls preventDefault,
 * and React's root handler runs before this document listener, so defaultPrevented covers it.
 */
const KEY_OWNING_SELECTOR = [
  'menu',
  'listbox',
  'dialog',
  'alertdialog',
  'tablist',
  'radiogroup',
  'slider',
  'tree',
  'combobox',
  'toolbar',
  'menubar',
  'spinbutton',
  'treegrid',
]
  .map((role) => `[role="${role}"]`)
  .join(', ');

function ownsKey(target: Element, key: string): boolean {
  if ((target instanceof HTMLElement && target.isContentEditable) || target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
  if (target.closest(KEY_OWNING_SELECTOR)) return true;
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
  venueZone,
  viewerZone,
  onOpenTimer,
}: LiveBarProps) {
  const clock = (ms: number) => venueClock(ms, venueZone);
  const { t } = useTranslation('runOfShow');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { now, paused, current, remaining, next, canNext, canBack, plannedEnd, projectedEnd, pace } = useLiveClock({
    live,
    rows,
    plannedMinutes,
    offsetMs,
  });
  const notes = current && notesKey ? cellsByRow.get(current.id)?.[notesKey]?.trim() : '';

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

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isCaller || pending || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target instanceof Element && ownsKey(e.target, e.key)) return;
    // An open dialog owns the keyboard even when focus slipped to the body behind it.
    if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
    // A held key never runs through cues: each step takes its own press. Still claim the
    // repeat so a held Space or arrow does not scroll the page.
    if (e.repeat) {
      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') e.preventDefault();
      return;
    }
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

  // One document listener reads the latest handler, so it never sees a stale step or pause.
  const keyHandler = useRef(onKeyDown);
  useEffect(() => {
    keyHandler.current = onKeyDown;
  });
  useEffect(() => {
    if (!isCaller) return;
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [isCaller]);

  const end = async () => {
    await act({ kind: 'end' });
    setConfirmEnd(false);
  };

  const pendingStyle = 'aria-disabled:pointer-events-none aria-disabled:opacity-50';
  const bandButton = 'h-12 border-accent-700 bg-transparent text-accent-50 hover:bg-accent-800 hover:text-accent-50';
  const over = remaining !== null && remaining < 0;
  const openTimer = onOpenTimer ? (
    <Button variant="outline" className={bandButton} onClick={onOpenTimer}>
      {t('follow.openTimer')}
    </Button>
  ) : null;
  const kbd = { kbd: <kbd className="rounded-chip border border-accent-700 px-1 font-sans text-accent-50" /> };

  return (
    <>
      <section
        aria-label={t('live.barLabel')}
        tabIndex={-1}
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
                  value={clock(projectedEnd)}
                  className="font-semibold text-accent-50"
                />
              </span>
            )}
            {plannedEnd !== null && (
              <span>
                <WithMetric
                  text={t('live.plannedEnd', { time: MARK })}
                  value={clock(plannedEnd)}
                  className="font-semibold text-accent-50"
                />
              </span>
            )}
            <span>
              <WithMetric text={t('live.now', { time: MARK })} value={clock(now)} className="font-semibold text-accent-50" />
              {zonesDiffer(venueZone, viewerZone, new Date(now)) && <> {t('live.venueTime', { city: zoneCity(venueZone) })}</>}
            </span>
            {zonesDiffer(venueZone, viewerZone, new Date(now)) && (
              <span>
                <WithMetric
                  text={t('live.yourTime', { time: MARK })}
                  value={formatClockIn(viewerZone, new Date(now))}
                  className="font-semibold text-accent-50"
                />
              </span>
            )}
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
              {openTimer}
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
            <div className="flex flex-wrap items-center gap-2">
              {openTimer}
              <Button variant="outline" className={bandButton} onClick={onTakeOver}>
                {t('live.takeOver')}
              </Button>
            </div>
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
      <EndShowDialog open={confirmEnd} onOpenChange={setConfirmEnd} pending={pending} onConfirm={() => void end()} />
    </>
  );
}
