import { formatClockIn } from '@/lib/dates';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, MoreHorizontal, Pause, Play } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
  /**
   * Set while the current row is out of view in the sheet: a one line strip under the bar
   * carries it (its clock time, time left, title, note) with a way back to the row.
   */
  docked?: { clock: string | null; onBack: () => void } | null;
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

/**
 * The one line band that sticks above the sheet while it is live or paused: state, countdown,
 * title, pace and the caller's controls. The current row's note lives in the sheet itself.
 */
export function LiveBar({
  live,
  rows,
  cellsByRow,
  showTitle,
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
  docked = null,
}: LiveBarProps) {
  const clock = (ms: number) => venueClock(ms, venueZone);
  const { t } = useTranslation('runOfShow');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const { now, paused, current, remaining, elapsed, canNext, canBack, isLast, plannedEnd, projectedEnd, pace, unscheduled } = useLiveClock({
    live,
    rows,
    plannedMinutes,
    offsetMs,
  });
  const planned = current?.durationSeconds ?? 0;
  const progress = planned > 0 ? Math.min(1, Math.max(0, elapsed / planned)) : 0;
  const notes = current && notesKey ? cellsByRow.get(current.id)?.[notesKey]?.trim() : '';

  // Who is calling, and which session: in the More menu, off the one line bar.
  const callingLine = [
    showTitle || null,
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
  const bandButton = 'h-10 border-accent-700 bg-transparent text-accent-50 hover:bg-accent-800 hover:text-accent-50';
  const over = remaining !== null && remaining < 0;
  const openTimer = onOpenTimer ? (
    <Button variant="outline" className={bandButton} onClick={onOpenTimer}>
      {t('follow.openTimer')}
    </Button>
  ) : null;
  const kbd = { kbd: <kbd className="rounded-chip border border-border px-1 font-sans" /> };
  const showYourTime = zonesDiffer(venueZone, viewerZone, new Date(now));

  return (
    <>
      <section
        aria-label={t('live.barLabel')}
        tabIndex={-1}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card bg-accent-900 px-4 py-2.5 text-accent-50 outline-none focus-visible:ring-2 focus-visible:ring-ring md:px-6"
      >
        {paused ? (
          <StatusPill tone="waiting" dot>
            {t('live.statePaused')}
          </StatusPill>
        ) : (
          <Badge variant="default" dot>
            {t('live.stateLive')}
          </Badge>
        )}
        {current && remaining !== null && (
          <Metric
            className={cn(
              'text-display-sm font-semibold leading-none text-accent-50',
              over && cn('rounded-control px-2 py-1', TONES.risk.bg, TONES.risk.fg),
            )}
          >
            {over ? `+${formatDuration(-remaining)}` : formatDuration(remaining)}
          </Metric>
        )}
        <div className="min-w-0 max-w-full">
          {current && (
            <p className="m-0 text-caption text-accent-200">
              <WithMetric text={t('live.leftOfShort', { duration: MARK })} value={formatDuration(current.durationSeconds ?? 0)} />
              {isLast && <> · {t('live.lastRow')}</>}
            </p>
          )}
          <p aria-live="polite" className="m-0 truncate text-control font-semibold">
            {current ? current.title : t('live.noCurrent')}
          </p>
        </div>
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
        <span className="flex flex-wrap gap-x-4 text-caption text-accent-200">
          {projectedEnd !== null && (
            <span>
              <WithMetric
                text={t('live.projectedEnd', { time: MARK })}
                value={clock(projectedEnd)}
                className="font-semibold text-accent-50"
              />
              {unscheduled && <> · {t('live.rehearsalPace')}</>}
            </span>
          )}
          {/* Secondary clocks only where the line has room for them. */}
          {plannedEnd !== null && (
            <span className="hidden 2xl:inline">
              <WithMetric
                text={t('live.plannedEnd', { time: MARK })}
                value={clock(plannedEnd)}
                className="font-semibold text-accent-50"
              />
            </span>
          )}
          <span className={cn(!showYourTime && 'hidden 2xl:inline')}>
            <WithMetric text={t('live.now', { time: MARK })} value={clock(now)} className="font-semibold text-accent-50" />
            {showYourTime && <> {t('live.venueTime', { city: zoneCity(venueZone) })}</>}
          </span>
          {showYourTime && (
            <span>
              <WithMetric
                text={t('live.yourTime', { time: MARK })}
                value={formatClockIn(viewerZone, new Date(now))}
                className="font-semibold text-accent-50"
              />
            </span>
          )}
        </span>

        {isCaller ? (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className={cn(bandButton, pendingStyle, 'w-10 px-0')}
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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(bandButton, 'w-10 px-0')}
                  aria-label={t('live.more')}
                >
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                {callingLine && (
                  <>
                    <p className="m-0 px-2 py-1.5 text-caption text-muted-foreground">{callingLine}</p>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem
                  disabled={pending}
                  onSelect={() => setConfirmEnd(true)}
                >
                  {t('live.end')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <div className="space-y-1 px-2 py-1.5 text-caption text-muted-foreground">
                  <p className="m-0">
                    <Trans t={t} i18nKey="live.keys.next" components={kbd} />
                  </p>
                  <p className="m-0">
                    <Trans t={t} i18nKey="live.keys.back" components={kbd} />
                  </p>
                  <p className="m-0">
                    <Trans t={t} i18nKey="live.keys.pause" components={kbd} />
                  </p>
                  <p className="m-0 pt-1">{t('live.editingOn')}</p>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
            {isLast ? (
              // Nowhere left to step: the big button ends the show, behind the same confirm.
              <Button
                className={cn('h-11 px-6 text-body font-semibold', pendingStyle)}
                aria-disabled={pending || undefined}
                onClick={() => {
                  if (!pending) setConfirmEnd(true);
                }}
              >
                {t('live.end')}
              </Button>
            ) : (
              <Button
                className={cn('h-11 px-6 text-body font-semibold', pendingStyle)}
                disabled={!canNext}
                aria-disabled={pending || undefined}
                onClick={() => step('next')}
              >
                {t('live.next')}
                <ChevronRight aria-hidden="true" />
              </Button>
            )}
          </div>
        ) : (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {live.callerName && (
              <span className="text-caption text-accent-200">{t('live.calledBy', { name: live.callerName })}</span>
            )}
            {openTimer}
            <Button variant="outline" className={bandButton} onClick={onTakeOver}>
              {t('live.takeOver')}
            </Button>
          </div>
        )}
      </section>

      {docked && current && (
        <div
          data-testid="live-docked-row"
          aria-label={t('live.dockLabel')}
          role="group"
          className="relative isolate -mt-1 flex items-center gap-3 overflow-hidden rounded-b-card border border-t-0 border-border bg-card px-4 py-2 text-control shadow-elev2"
        >
          {/* An opaque card under a wash: the sheet scrolls beneath this strip. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-accent-tint" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-primary"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
          <StatusPill tone="accent" dot>
            {t('live.chipNow')}
          </StatusPill>
          {docked.clock && <Metric size="body">{docked.clock}</Metric>}
          {remaining !== null && (
            <span className={cn('shrink-0 font-semibold', over ? TONES.risk.fg : 'text-accent-700')}>
              <WithMetric
                text={t(over ? 'live.overShort' : 'live.leftShort', { duration: MARK })}
                value={formatDuration(Math.abs(remaining))}
              />
            </span>
          )}
          <span className="shrink-0 text-body font-semibold">{current.title}</span>
          {notes && (
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {notesLabel ? t('live.notesLine', { label: notesLabel, notes }) : notes}
            </span>
          )}
          <Button variant="secondary" size="sm" className="ml-auto shrink-0" onClick={docked.onBack}>
            {t('live.backToRow')}
          </Button>
        </div>
      )}

      {/* Outside the section: keys pressed in the dialog must not reach the bar's shortcuts. */}
      <EndShowDialog open={confirmEnd} onOpenChange={setConfirmEnd} pending={pending} onConfirm={() => void end()} />
    </>
  );
}
