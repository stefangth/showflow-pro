import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { StatusDot } from '@/components/ui/status-dot';
import { TONES } from '@/components/ui/tones';
import { formatWallClock } from '@/lib/dates';
import { formatDuration } from '@/lib/runOfShow/timing';
import type { RunOfShowProblem } from '@/lib/runOfShow/problems';
import { cn } from '@/lib/utils';
import { MARK, WithMetric } from './live/WithMetric';

/** What a line of the list does when clicked. */
export type ProblemAction = { label: string; onClick: () => void };

type Props = {
  problems: readonly RunOfShowProblem[];
  /** Scrolls to a row or section by id. */
  onJump: (rowId: string) => void;
  /** The action for a booked person on no row (Open editor on the date sheet, Focus in the editor). */
  personAction?: ProblemAction;
};

/**
 * The amber "N to check" chip next to the plan pill, and its list. Editors only, never while
 * live: the caller decides that. Each line says what is wrong and jumps to where it is.
 */
export function ProblemsCheck({ problems, onJump, personAction }: Props) {
  const { t } = useTranslation('runOfShow');
  const [open, setOpen] = useState(false);
  if (problems.length === 0) return null;
  const count = problems.length;

  const act = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="run-of-show-checks"
          aria-label={t('problems.chipLabel', { count })}
          className={cn(
            'inline-flex h-6 items-center gap-1 rounded-chip border pl-1.5 pr-2 text-caption font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            TONES.waiting.fg,
            open ? cn('border-transparent', TONES.waiting.bg) : 'border-border bg-background hover:bg-hover-tint',
          )}
        >
          <TriangleAlert aria-hidden className="h-3.5 w-3.5 shrink-0" />
          <WithMetric text={t('problems.chip', { count, n: MARK })} value={count} size="body" className="text-caption font-semibold" />
          <ChevronDown aria-hidden className="h-3 w-3 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[26rem] max-w-[calc(100vw-2rem)] overflow-hidden p-0">
        <div className="flex flex-col gap-0.5 border-b border-border px-3.5 pb-2.5 pt-3">
          <p className="m-0 text-body font-semibold">{t('problems.title', { count })}</p>
          <p className="m-0 text-caption text-muted-foreground">{t('problems.hint')}</p>
        </div>
        <ul role="list" className="m-0 list-none p-0">
          {problems.map((p) => {
            const action = actionFor(p);
            return (
              <li
                key={keyFor(p)}
                data-problem={p.kind}
                className="grid grid-cols-[0.75rem_minmax(0,1fr)_auto] items-start gap-2.5 border-b border-border px-3.5 py-2.5"
              >
                <StatusDot tone={p.tone} className="mt-1.5" />
                <div className="flex flex-col gap-0.5 text-control">
                  <span className="font-semibold text-foreground">
                    <ProblemTitle problem={p} />
                  </span>
                  <span className="text-muted-foreground">
                    <ProblemDetail problem={p} />
                  </span>
                </div>
                {action && (
                  <button
                    type="button"
                    onClick={act(action.onClick)}
                    className="-mx-1 whitespace-nowrap rounded-chip px-1 text-caption font-semibold text-accent-text hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {action.label}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="m-0 bg-well-tint px-3.5 py-2 text-caption text-muted-foreground">{t('problems.footer')}</p>
      </PopoverContent>
    </Popover>
  );

  function actionFor(p: RunOfShowProblem): ProblemAction | null {
    if (p.kind === 'notOnRow') return personAction ?? null;
    if (p.kind === 'overPlan') {
      const rowId = p.rowId;
      return rowId ? { label: t('problems.goToSection'), onClick: () => onJump(rowId) } : null;
    }
    const rowId = p.rowId;
    return { label: t('problems.goToRow'), onClick: () => onJump(rowId) };
  }
}

function keyFor(p: RunOfShowProblem): string {
  switch (p.kind) {
    case 'notBooked':
      return `${p.kind}:${p.rowId}:${p.artistId}`;
    case 'notOnRow':
      return `${p.kind}:${p.artistId}`;
    case 'overPlan':
      return p.kind;
    default:
      return `${p.kind}:${p.rowId}`;
  }
}

function ProblemTitle({ problem: p }: { problem: RunOfShowProblem }) {
  const { t } = useTranslation('runOfShow');
  const name = (n: string) => (n.trim() === '' ? t('problems.someone') : n);
  const row = (title: string) => (title.trim() === '' ? t('problems.aRow') : title);
  switch (p.kind) {
    case 'notBooked':
      return <>{t('problems.notBooked.title', { name: name(p.name) })}</>;
    case 'overPlan':
      return <WithMetric text={t('problems.overPlan.title', { duration: MARK })} value={formatDuration(p.seconds)} size="body" />;
    case 'noLength':
      return <>{t('problems.noLength.title', { row: row(p.rowTitle) })}</>;
    case 'untitled':
      return p.startClock ? (
        <WithMetric text={t('problems.untitled.title', { time: MARK })} value={formatWallClock(p.startClock)} size="body" />
      ) : (
        <>{t('problems.untitled.titleNoTime')}</>
      );
    case 'notOnRow':
      return <>{t('problems.notOnRow.title', { name: name(p.name) })}</>;
  }
}

function ProblemDetail({ problem: p }: { problem: RunOfShowProblem }) {
  const { t } = useTranslation('runOfShow');
  switch (p.kind) {
    case 'notBooked': {
      const row = p.rowTitle.trim() === '' ? t('problems.aRow') : p.rowTitle;
      return p.startClock ? (
        <WithMetric text={t('problems.notBooked.detail', { row, time: MARK })} value={formatWallClock(p.startClock)} size="body" />
      ) : (
        <>{t('problems.notBooked.detailNoTime', { row })}</>
      );
    }
    case 'overPlan':
      return p.endClock && p.plannedEndClock ? (
        <WithMetric
          text={t('problems.overPlan.detail', { end: MARK, planned: MARK })}
          value={[formatWallClock(p.endClock), formatWallClock(p.plannedEndClock)]}
          size="body"
        />
      ) : (
        <>{t('problems.overPlan.detailNoClock')}</>
      );
    case 'noLength':
      return <WithMetric text={t('problems.noLength.detail', { duration: MARK })} value={formatDuration(0)} />;
    case 'untitled':
      return <>{t('problems.untitled.detail')}</>;
    case 'notOnRow':
      return <>{t('problems.notOnRow.detail')}</>;
  }
}
