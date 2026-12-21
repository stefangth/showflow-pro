import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import { TONES } from '@/components/ui/tones';
import { cn } from '@/lib/utils';
import { formatWallClock } from '@/lib/dates';
import { planStrip, type LiveRow } from '@/lib/runOfShow/live';
import { formatDuration, type planDelta } from '@/lib/runOfShow/timing';
import { UntimedText } from '../TotalVsPlan';
import { MARK, WithMetric } from './WithMetric';

/** The Edit schedule field an Add action focuses. */
export type PlanStripFocus = 'session1' | 'plannedLength';

type Props = {
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  /** Item rows left out of timing; adds "1 row not timed" when above zero. */
  untimedCount?: number;
  /** Set for people who may edit the date: an empty start or length becomes an Add action
   *  that opens Edit schedule on that field. Without it, empty values are faint placeholders. */
  onEditSchedule?: (focus: PlanStripFocus) => void;
};

/** Value first, label under it (Stefan, 2026-12-17). */
function Cell({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-h-[22px] items-center">{children}</div>
      <Eyebrow>{label}</Eyebrow>
    </div>
  );
}

/** A faint stand-in in the value's shape for readers: drawn, so screen readers hear "Not set". */
function Placeholder({ shape, label }: { shape: string; label: string }) {
  return (
    <>
      <Metric size="plan" className="text-[var(--text-faint)]">
        <span aria-hidden>{shape}</span>
      </Metric>
      <span className="sr-only">{label}</span>
    </>
  );
}

function AddAction({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-1 inline-flex items-center gap-1.5 rounded-chip px-1 text-control font-medium text-accent-600 transition-colors hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {children}
    </button>
  );
}

/** Planned start, length and end, the timed rows, and the rows total against the plan. */
export function PlanStrip({ anchor, plannedMinutes, rows, totalSeconds, delta, untimedCount = 0, onEditSchedule }: Props) {
  const { t } = useTranslation('runOfShow');
  const strip = planStrip({ anchor, plannedMinutes, rows });
  const notSet = t('plan.notSet');
  const editable = onEditSchedule !== undefined;

  const plannedLength = strip.plannedLengthSeconds === null ? null : formatDuration(strip.plannedLengthSeconds);

  // The last cell: the rows total as the value, and how it sits against the plan in the label.
  // Over plan is the risk; under or on plan is good news.
  const totalTone = delta === null || delta.state === 'on' ? null : delta.state === 'over' ? TONES.risk.fg : TONES.confirmed.fg;
  const versus =
    delta === null ? (
      t('plan.noPlanToCompare')
    ) : delta.state === 'on' ? (
      <span className={TONES.confirmed.fg}>{t('plan.on')}</span>
    ) : (
      <span className={totalTone ?? undefined}>
        <WithMetric text={t(`plan.${delta.state}`, { duration: MARK })} value={formatDuration(delta.deltaSeconds)} className="text-eyebrow" />
      </span>
    );

  return (
    <Card className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)]">
      <Cell label={t('plan.start')}>
        {strip.plannedStart !== null ? (
          <Metric size="plan">{formatWallClock(strip.plannedStart)}</Metric>
        ) : editable ? (
          <AddAction onClick={() => onEditSchedule('session1')}>{t('plan.addStart')}</AddAction>
        ) : (
          <Placeholder shape="--:--" label={notSet} />
        )}
      </Cell>
      <Cell label={t('plan.length')}>
        {plannedLength !== null ? (
          <Metric size="plan">{plannedLength}</Metric>
        ) : editable ? (
          <AddAction onClick={() => onEditSchedule('plannedLength')}>{t('plan.addLength')}</AddAction>
        ) : (
          <Placeholder shape="-:--:--" label={notSet} />
        )}
      </Cell>
      <Cell label={t('plan.end')}>
        {strip.plannedEnd !== null ? (
          <Metric size="plan">{formatWallClock(strip.plannedEnd)}</Metric>
        ) : editable ? (
          // Worked out from the start, so it never asks for input itself.
          <span className="text-control font-medium text-[var(--text-faint)]">{t('plan.needsStart')}</span>
        ) : (
          <Placeholder shape="--:--" label={notSet} />
        )}
      </Cell>
      <Cell label={t('plan.timedRowsLabel')}>
        <Metric size="plan">{strip.timedRows}</Metric>
      </Cell>
      <div className="col-span-2 flex min-w-0 flex-col gap-1 md:col-span-1">
        <div className="flex min-h-[22px] items-center">
          <Metric size="plan" className={cn(totalTone)}>{formatDuration(totalSeconds)}</Metric>
        </div>
        <Eyebrow>
          {delta === null ? (
            <>
              {t('plan.rowsAddUp')} · {versus}
            </>
          ) : (
            <>
              {versus} · {t('plan.rowsAddUp')}
            </>
          )}
        </Eyebrow>
        {untimedCount > 0 && (
          <p className="m-0 text-control">
            <UntimedText count={untimedCount} />
          </p>
        )}
      </div>
    </Card>
  );
}

/**
 * The plan strip folded into the stuck toolbar: start, planned length and end on one line, and
 * how the rows sit against the plan. Values stay in mono, as on the strip itself.
 */
export function PlanStripFolded({
  anchor,
  plannedMinutes,
  rows,
  delta,
}: Pick<Props, 'anchor' | 'plannedMinutes' | 'rows' | 'delta'>) {
  const { t } = useTranslation('runOfShow');
  const strip = planStrip({ anchor, plannedMinutes, rows });
  const parts: { key: string; text: string; value: string }[] = [];
  if (strip.plannedStart !== null) parts.push({ key: 'start', text: t('plan.folded.start', { time: MARK }), value: formatWallClock(strip.plannedStart) });
  if (strip.plannedLengthSeconds !== null)
    parts.push({ key: 'length', text: t('plan.folded.length', { duration: MARK }), value: formatDuration(strip.plannedLengthSeconds) });
  if (strip.plannedEnd !== null) parts.push({ key: 'end', text: t('plan.folded.end', { time: MARK }), value: formatWallClock(strip.plannedEnd) });

  return (
    <div data-testid="plan-strip-folded" className="flex shrink-0 items-baseline gap-4 whitespace-nowrap text-caption text-muted-foreground">
      {parts.map((p) => (
        <span key={p.key}>
          <WithMetric text={p.text} value={p.value} size="plan" className="text-body" />
        </span>
      ))}
      {delta !== null && (
        <span className="self-center">
          <StatusPill tone={delta.state === 'over' ? 'risk' : 'confirmed'} dot>
            {delta.state === 'on' ? (
              t('plan.on')
            ) : (
              <WithMetric text={t(`plan.${delta.state}`, { duration: MARK })} value={formatDuration(delta.deltaSeconds)} className="text-eyebrow" />
            )}
          </StatusPill>
        </span>
      )}
    </div>
  );
}
