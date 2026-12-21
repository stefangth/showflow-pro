import { Trans, useTranslation } from 'react-i18next';
import { Eye, EyeOff, Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Metric } from '@/components/ui/metric';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusPill } from '@/components/ui/status-pill';
import { formatWallClock } from '@/lib/dates';
import { planStrip, type LiveRow } from '@/lib/runOfShow/live';
import type { SectionSpan } from '@/lib/runOfShow/sections';
import { formatDuration, type planDelta } from '@/lib/runOfShow/timing';
import { UntimedText } from './TotalVsPlan';
import { ShowSpine } from './ShowSpine';
import { MARK, WithMetric } from './live/WithMetric';
import type { PlanStripFocus } from './live/PlanStrip';

/** The Focus picker's value for All. */
export const FOCUS_ALL = '__all__';

type Props = {
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  untimedCount?: number;
  /** People who may edit the date: a missing start or length becomes an Add action. */
  onEditSchedule?: (focus: PlanStripFocus) => void;
  /** Who can read the sheet, as a small muted line with an eye. */
  access?: { text: string; readable: boolean };
  /** "Copied from ...", already formatted. */
  copiedFromLabel?: string;
  spans: readonly SectionSpan[];
  /** Scrolls the grid to a section. Without it the spine is not interactive. */
  onJump?: (sectionId: string) => void;
  /** Editors: the Focus picker. `value` is a column key, or null for All. */
  focus?: {
    value: string | null;
    options: { key: string; label: string }[];
    onChange: (key: string | null) => void;
  };
  /** Editors: the "N to check" chip, right after the plan pill. */
  checks?: React.ReactNode;
};

function AddAction({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-1 inline-flex items-center gap-1.5 rounded-chip px-1 text-control font-medium text-accent-text transition-colors hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {children}
    </button>
  );
}

/**
 * The plan as one card: planned start to end, planned length, timed rows, how the rows sit
 * against the plan and who can read the sheet on the first line, with the Focus picker on the
 * right; the spine of sections under it.
 */
export function PlanCard({
  anchor,
  plannedMinutes,
  rows,
  totalSeconds,
  delta,
  untimedCount = 0,
  onEditSchedule,
  access,
  copiedFromLabel,
  spans,
  onJump,
  focus,
  checks,
}: Props) {
  const { t } = useTranslation('runOfShow');
  const strip = planStrip({ anchor, plannedMinutes, rows });
  const editable = onEditSchedule !== undefined;
  const AccessIcon = access?.readable ? Eye : EyeOff;

  return (
    <Card data-testid="plan-card" aria-label={t('plan.card.label')} role="region" className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="flex flex-wrap items-baseline gap-x-4 gap-y-1 whitespace-nowrap text-caption text-muted-foreground">
          {strip.plannedStart !== null && strip.plannedEnd !== null ? (
            <span data-testid="plan-range">
              <WithMetric
                text={t('plan.card.range', { start: MARK, end: MARK })}
                value={[formatWallClock(strip.plannedStart), formatWallClock(strip.plannedEnd)]}
                size="plan"
              />
            </span>
          ) : (
            editable && <AddAction onClick={() => onEditSchedule('session1')}>{t('plan.addStart')}</AddAction>
          )}
          {strip.plannedLengthSeconds !== null ? (
            <span data-testid="plan-length">
              <WithMetric
                text={t('plan.folded.length', { duration: MARK })}
                value={formatDuration(strip.plannedLengthSeconds)}
                size="plan"
              />
            </span>
          ) : (
            editable && <AddAction onClick={() => onEditSchedule('plannedLength')}>{t('plan.addLength')}</AddAction>
          )}
          <span>
            <Trans
              i18nKey="plan.card.timedRows"
              ns="runOfShow"
              count={strip.timedRows}
              components={{ m: <Metric>{null}</Metric> }}
            />
          </span>
        </span>
        {delta === null ? (
          <span className="text-caption text-muted-foreground">
            <WithMetric text={t('plan.card.rowsTotal', { duration: MARK })} value={formatDuration(totalSeconds)} size="inline" />
          </span>
        ) : (
          <StatusPill tone={delta.state === 'over' ? 'waiting' : 'confirmed'} dot>
            {delta.state === 'on' ? (
              t('plan.card.onPill')
            ) : (
              <WithMetric text={t(`plan.${delta.state}`, { duration: MARK })} value={formatDuration(delta.deltaSeconds)} size="inline" />
            )}
          </StatusPill>
        )}
        {checks}
        {untimedCount > 0 && (
          <span className="text-caption">
            <UntimedText count={untimedCount} />
          </span>
        )}
        {access && (
          <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
            <AccessIcon aria-hidden className="h-3.5 w-3.5 shrink-0" />
            {access.text}
          </span>
        )}
        {copiedFromLabel && <span className="text-caption text-muted-foreground">{copiedFromLabel}</span>}
        {focus && focus.options.length > 0 && (
          <div className="ml-auto flex max-w-full items-center overflow-x-auto rounded-control bg-well-tint pl-2">
            <span aria-hidden="true" className="shrink-0 pr-1 text-caption text-muted-foreground">
              {t('focus.label')}
            </span>
            <SegmentedControl
              semantics="radio"
              aria-label={t('focus.label')}
              className="bg-transparent"
              value={focus.value ?? FOCUS_ALL}
              onChange={(v) => focus.onChange(v === FOCUS_ALL ? null : v)}
              options={[
                { value: FOCUS_ALL, label: t('focus.all') },
                ...focus.options.map((o) => ({ value: o.key, label: o.label })),
              ]}
            />
          </div>
        )}
      </div>
      <ShowSpine spans={spans} onJump={onJump} />
    </Card>
  );
}
