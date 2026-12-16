import type { MouseEvent } from 'react';
import { ListOrdered } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import { formatDuration } from '@/lib/runOfShow/timing';
import { runOfShowKindFor, runOfShowStatus, type RunOfShowCardContext } from '@/lib/calendar/runOfShowAction';
import { cn } from '@/lib/utils';

interface RunOfShowButtonProps {
  ctx: RunOfShowCardContext;
  showDateId: string;
  testId: string;
  className?: string;
}

/**
 * Small secondary "Create / Edit / View run of show" button. Never primary. Its click never
 * reaches the card or row it sits in, which have their own open behaviour.
 */
export function RunOfShowButton({ ctx, showDateId, testId, className }: RunOfShowButtonProps) {
  const { t } = useTranslation('bookings');
  const kind = runOfShowKindFor(ctx, showDateId);
  if (!kind) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className={className}
      data-testid={testId}
      onClick={(event: MouseEvent) => {
        event.stopPropagation();
        ctx.onOpen(showDateId);
      }}
    >
      <ListOrdered aria-hidden />
      {t(`calendar.runOfShow.${kind}`)}
    </Button>
  );
}

/** Splits a translated sentence on a placeholder so the figure can render as a Metric. */
function withMetric(sentence: string, figure: string) {
  const [before, after = ''] = sentence.split('\u0000');
  return (
    <>
      {before}
      <Metric>{figure}</Metric>
      {after}
    </>
  );
}

function StatusText({ ctx, showDateId, plannedMinutes }: { ctx: RunOfShowCardContext; showDateId: string; plannedMinutes?: number | null }) {
  const { t } = useTranslation('bookings');
  const status = runOfShowStatus(ctx.summaries.get(showDateId), plannedMinutes);
  if (status.kind === 'notStarted') return <>{t('calendar.runOfShow.notStarted')}</>;
  const { plan } = status;
  return (
    <>
      {withMetric(t('calendar.runOfShow.rows', { count: status.rowCount, value: '\u0000' }), String(status.rowCount))}
      {' · '}
      <Metric>{formatDuration(status.totalSeconds)}</Metric>
      {plan && (
        <>
          {' · '}
          {plan.state === 'on'
            ? t('calendar.runOfShow.onPlan')
            : withMetric(
                t(plan.state === 'over' ? 'calendar.runOfShow.overPlan' : 'calendar.runOfShow.underPlan', {
                  duration: '\u0000',
                }),
                formatDuration(plan.deltaSeconds),
              )}
        </>
      )}
    </>
  );
}

interface RunOfShowStatusLineProps {
  ctx: RunOfShowCardContext;
  showDateId: string;
  plannedMinutes?: number | null;
  /** Several dates on one day: each line carries its own button. */
  withButton?: boolean;
  className?: string;
}

/** Day detail status row on a well tint: list icon, "Run of show", and how far the sheet is. */
export function RunOfShowStatusLine({ ctx, showDateId, plannedMinutes, withButton, className }: RunOfShowStatusLineProps) {
  const { t } = useTranslation('bookings');
  return (
    <div
      data-testid={`day-rail-ros-${showDateId}`}
      className={cn('flex flex-wrap items-center gap-2.5 rounded-control bg-well-tint px-3 py-2', className)}
    >
      <ListOrdered aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
      {/* A 7rem floor keeps the text readable: when the button does not fit beside it, the
          button wraps to its own line instead of squeezing the text to one word per line. */}
      <div data-testid={`day-rail-ros-text-${showDateId}`} className="min-w-0 flex-1 basis-28">
        <p className="text-control font-medium text-foreground">{t('calendar.runOfShow.title')}</p>
        <p data-testid={`day-rail-ros-status-${showDateId}`} className="text-eyebrow text-muted-foreground">
          <StatusText ctx={ctx} showDateId={showDateId} plannedMinutes={plannedMinutes} />
        </p>
      </div>
      {withButton && (
        <RunOfShowButton ctx={ctx} showDateId={showDateId} testId={`day-rail-ros-button-${showDateId}`} className="shrink-0" />
      )}
    </div>
  );
}
