import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { formatDateWithWeekday } from '@/lib/dates';
import { termLabel } from '@/i18n/terms';
import { useOrgKind } from '@/hooks/useOrgKind';
import { PlanStrip, PlanStripFolded, type PlanStripFocus } from './live/PlanStrip';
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
  /** The session's start clock and the date's planned length, for the plan strip. */
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  /** Item rows left out of timing. */
  untimedCount?: number;
  /** "Copied from ...", already formatted. Editors only: the page passes nothing for readers. */
  copiedFromLabel?: string;
  /** A muted note under the title, e.g. who can read the sheet. Shares one line with copiedFromLabel. */
  note?: string;
  /** View controls for the toolbar's left group, after the session switch (Plan / Actual, run picker). */
  viewControls?: ReactNode;
  /** Actions for the toolbar's right group (Share, Export, History, More, Go live last). */
  actions?: ReactNode;
  /** Appended to the sub-line after the venue, e.g. "called by Anna K.". */
  callerLabel?: string;
  /** While the sheet is live: the live bar, shown in place of the plan strip. */
  live?: ReactNode;
  /** Hides the plan strip (Actual vs plan shows its own summary instead). */
  hidePlanStrip?: boolean;
  /** The page mini, right under the title like on every other page. */
  mini?: ReactNode;
  /** For people who may edit the date: the plan strip's Add start and Add length open Edit schedule. */
  onEditSchedule?: (focus: PlanStripFocus) => void;
  /**
   * The toolbar sticks to the top of the page and, once stuck, folds the title and plan strip
   * into itself. Off while the live bar is the stuck band.
   */
  stickyToolbar?: boolean;
  /** The toolbar's box, so the page can stick the column labels right under it. */
  toolbarRef?: Ref<HTMLDivElement>;
};

/**
 * Back link, title block, then one toolbar row (view controls left, actions right) and the plan
 * strip (or the live bar while live).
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
  note,
  viewControls,
  actions,
  callerLabel,
  live,
  hidePlanStrip = false,
  onEditSchedule,
  mini,
  stickyToolbar = false,
  toolbarRef,
}: Props) {
  const { t, i18n } = useTranslation('runOfShow');
  const orgKind = useOrgKind();
  const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
  const sub = [formatDateWithWeekday(dateIso), venue, callerLabel].filter(Boolean).join(' · ');
  const back = useRunOfShowBackLink();
  const hasViewGroup = sessions.length > 1 || !!viewControls;
  const hasToolbar = hasViewGroup || !!actions;
  const { sentinelRef, stuck: stuckNow } = useStuck<HTMLDivElement>();
  const stuck = stickyToolbar && stuckNow;
  const showPlan = !hidePlanStrip && !live;

  // A fragment, not a wrapper: a sticky toolbar only sticks inside its parent, so it must be
  // a direct child of the page (as the live bar is).
  return (
    <>
      <div className="space-y-4">
        <Link
          to={back.to}
          className="inline-flex items-center gap-1.5 text-control text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t(back.labelKey)}
        </Link>
        <PageHeader eyebrow={termLabel('runOfShow', lang, orgKind)} title={showTitle} sub={sub} />
        {mini}
      </div>
      {hasToolbar && stickyToolbar && <div ref={sentinelRef} aria-hidden="true" className="h-0" />}
      {hasToolbar && (
        // One line under the title: it scrolls sideways on a phone instead of wrapping. The small
        // vertical padding keeps focus rings from being clipped by the scroll box. Stuck, it
        // spans the page as one bar: title and plan on the left, the same actions on the right.
        // The before layer paints over the page padding above it, like the live bar's.
        <div
          ref={toolbarRef}
          data-testid="run-of-show-toolbar-band"
          data-stuck={stuck ? 'true' : undefined}
          className={cn(
            // Actions marked data-fold-hide (Replace from another date) wait at the top too.
            '[&[data-stuck=true]_[data-fold-hide]]:hidden',
            stickyToolbar &&
              '!mt-0 sticky top-0 z-30 before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-background',
            stuck && '-mx-4 -mb-2 border-b border-border bg-card px-3 py-1 shadow-elev1 sm:-mx-6 sm:px-5',
          )}
        >
          <div
            data-testid="run-of-show-toolbar"
            className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1"
          >
            {stuck && (
              <div data-testid="run-of-show-toolbar-folded" className="flex min-w-0 flex-1 items-center gap-4 pr-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-semibold text-foreground">{showTitle}</span>
                  <span className="truncate text-caption text-muted-foreground">
                    {[formatDateWithWeekday(dateIso), venue].filter(Boolean).join(' · ')}
                  </span>
                </div>
                {showPlan && (
                  <>
                    <span aria-hidden="true" className="h-7 w-px shrink-0 bg-border" />
                    <PlanStripFolded anchor={anchor} plannedMinutes={plannedMinutes} rows={rows} delta={delta} />
                  </>
                )}
              </div>
            )}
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
            {actions && (
              <div data-testid="run-of-show-toolbar-actions" className="ml-auto flex shrink-0 items-center gap-2">
                {actions}
              </div>
            )}
          </div>
        </div>
      )}
      {(copiedFromLabel || note) && (
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-control text-muted-foreground">
          {copiedFromLabel && <span>{copiedFromLabel}</span>}
          {copiedFromLabel && note && <span aria-hidden="true">·</span>}
          {note && <span>{note}</span>}
        </p>
      )}
      {hidePlanStrip ? null : live ?? (
        <PlanStrip
          anchor={anchor}
          plannedMinutes={plannedMinutes}
          rows={rows}
          totalSeconds={totalSeconds}
          delta={delta}
          untimedCount={untimedCount}
          onEditSchedule={onEditSchedule}
        />
      )}
    </>
  );
}
