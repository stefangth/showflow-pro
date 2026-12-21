import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CircleHelp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { formatDateWithWeekday } from '@/lib/dates';
import type { SectionSpan } from '@/lib/runOfShow/sections';
import { PlanStripFolded, type PlanStripFocus } from './live/PlanStrip';
import { PlanCard } from './PlanCard';
import { cn } from '@/lib/utils';
import { useStuck } from './useStuck';
import type { LiveRow } from '@/lib/runOfShow/live';
import type { planDelta } from '@/lib/runOfShow/timing';

export type RunOfShowSession = 1 | 2 | 3;

type Props = {
  showTitle: string;
  dateIso: string;
  venue: string | null;
  /** The sessions that have a time. The switch only shows for two or three. */
  sessions: RunOfShowSession[];
  session: RunOfShowSession;
  onSessionChange: (session: RunOfShowSession) => void;
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  /** The session's start clock and the date's planned length, for the plan card. */
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  /** Item rows left out of timing. */
  untimedCount?: number;
  /** "Copied from ...", already formatted. Editors only: the page passes nothing for readers. */
  copiedFromLabel?: string;
  /** Who can read the sheet: a small muted line with an eye in the plan card. */
  access?: { text: string; readable: boolean };
  /** The sheet's sections, for the spine under the plan. */
  spans?: readonly SectionSpan[];
  /** Scrolls the grid to a section from the spine. */
  onJump?: (sectionId: string) => void;
  /** Editors: the Focus picker in the plan card. */
  focus?: React.ComponentProps<typeof PlanCard>['focus'];
  /** Editors: the "N to check" chip in the plan card, beside the plan pill. */
  checks?: ReactNode;
  /** View controls after the session switch (Plan / Actual, run picker). */
  viewControls?: ReactNode;
  /** Actions on the right (Share, Export, History, More, Go live last). */
  actions?: ReactNode;
  /** The Guide button: opens and folds the page mini. Absent when there is no mini to open. */
  guide?: { open: boolean; onToggle: () => void };
  /** Appended to the sub line after the venue, e.g. "called by Anna K.". */
  callerLabel?: string;
  /** While the sheet is live: the live bar, shown in place of the plan card. */
  live?: ReactNode;
  /** Hides the plan card (Actual vs plan shows its own summary instead). */
  hidePlanStrip?: boolean;
  /** The page mini, under the header row while it is open. */
  mini?: ReactNode;
  /** For people who may edit the date: the plan card's Add start and Add length open Edit schedule. */
  onEditSchedule?: (focus: PlanStripFocus) => void;
  /**
   * The header row sticks to the top of the page and, once stuck, folds the plan into itself.
   * Off while the live bar is the stuck band.
   */
  stickyToolbar?: boolean;
  /** The header row's box, so the page can stick the column labels right under it. */
  toolbarRef?: Ref<HTMLDivElement>;
};

const NO_SPANS: readonly SectionSpan[] = [];

/**
 * One compact row from the top: back, title with date and venue, then the view controls and
 * the actions. Under it the page mini (while open) and the plan card, or the live bar while
 * live.
 */
export function RunOfShowHeader({
  showTitle,
  dateIso,
  venue,
  sessions,
  session,
  onSessionChange,
  totalSeconds,
  delta,
  anchor,
  plannedMinutes,
  rows,
  untimedCount = 0,
  copiedFromLabel,
  access,
  spans = NO_SPANS,
  onJump,
  focus,
  checks,
  viewControls,
  actions,
  guide,
  callerLabel,
  live,
  hidePlanStrip = false,
  onEditSchedule,
  mini,
  stickyToolbar = false,
  toolbarRef,
}: Props) {
  const { t } = useTranslation('runOfShow');
  const sub = [formatDateWithWeekday(dateIso), venue, callerLabel].filter(Boolean).join(' · ');
  const back = useRunOfShowBackLink();
  const hasViewGroup = sessions.length > 1 || !!viewControls;
  const { sentinelRef, stuck: stuckNow } = useStuck<HTMLDivElement>();
  const stuck = stickyToolbar && stuckNow;
  const showPlan = !hidePlanStrip && !live;

  // A fragment, not a wrapper: a sticky row only sticks inside its parent, so it must be a
  // direct child of the page (as the live bar is).
  return (
    <>
      {stickyToolbar && <div ref={sentinelRef} aria-hidden="true" className="h-0" />}
      {/* Stuck, it spans the page as one bar with the plan folded in. The before layer paints
          over the page padding above it, like the live bar's. */}
      <div
        ref={toolbarRef}
        data-testid="run-of-show-toolbar-band"
        data-stuck={stuck ? 'true' : undefined}
        className={cn(
          // Actions marked data-fold-hide wait at the top.
          '[&[data-stuck=true]_[data-fold-hide]]:hidden',
          stickyToolbar &&
            '!mt-0 sticky top-0 z-30 bg-background before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-background',
          stuck && '-mx-4 -mb-2 border-b border-border bg-card px-3 py-1 shadow-elev1 sm:-mx-6 sm:px-5',
        )}
      >
        <div data-testid="run-of-show-toolbar" className="flex flex-wrap items-center gap-x-3 gap-y-2 py-1">
          <Button asChild variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground">
            <Link to={back.to} aria-label={t(back.labelKey)}>
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
          <div data-testid="run-of-show-title" className="flex min-w-0 flex-1 basis-64 items-baseline gap-3">
            <h1 className="m-0 truncate text-title font-semibold tracking-tight text-foreground">{showTitle}</h1>
            {sub && <span className="hidden truncate text-body text-muted-foreground sm:inline">{sub}</span>}
            {stuck && showPlan && (
              <span data-testid="run-of-show-toolbar-folded" className="hidden self-center lg:inline-flex">
                <PlanStripFolded anchor={anchor} plannedMinutes={plannedMinutes} rows={rows} delta={delta} />
              </span>
            )}
          </div>
          {/* Folded, the bar keeps only the actions: the view switches wait at the top. */}
          {hasViewGroup && !stuck && (
            <div data-testid="run-of-show-toolbar-view" className="flex shrink-0 items-center gap-2">
              {sessions.length > 1 && (
                <SegmentedControl
                  aria-label={t('editor.sessions')}
                  value={String(session)}
                  onChange={(v) => onSessionChange(Number(v) as RunOfShowSession)}
                  options={sessions.map((n) => ({ value: String(n), label: t('editor.session', { n }) }))}
                />
              )}
              {viewControls}
            </div>
          )}
          {(actions || guide) && (
            // One line: it scrolls sideways on a phone instead of wrapping. The small padding
            // keeps focus rings from being clipped by the scroll box.
            <div
              data-testid="run-of-show-toolbar-actions"
              className="-mx-1 ml-auto flex max-w-full shrink-0 items-center gap-2 overflow-x-auto px-1 py-1"
            >
              {guide && (
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  className="h-9 w-9 rounded-control text-muted-foreground"
                  aria-label={t('editor.guide')}
                  aria-pressed={guide.open}
                  onClick={guide.onToggle}
                >
                  <CircleHelp aria-hidden="true" />
                </Button>
              )}
              {actions}
            </div>
          )}
        </div>
      </div>
      {mini}
      {hidePlanStrip ? null : live ?? (
        <PlanCard
          anchor={anchor}
          plannedMinutes={plannedMinutes}
          rows={rows}
          totalSeconds={totalSeconds}
          delta={delta}
          untimedCount={untimedCount}
          onEditSchedule={onEditSchedule}
          access={access}
          copiedFromLabel={copiedFromLabel}
          spans={spans}
          onJump={onJump}
          focus={focus}
          checks={checks}
        />
      )}
    </>
  );
}
