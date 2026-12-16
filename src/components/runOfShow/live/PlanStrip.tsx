import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { StatusPill } from '@/components/ui/status-pill';
import type { Tone } from '@/components/ui/tones';
import { planStrip, type LiveRow } from '@/lib/runOfShow/live';
import { formatDuration, type planDelta } from '@/lib/runOfShow/timing';
import { UntimedText } from '../TotalVsPlan';

type Props = {
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  /** Item rows left out of timing; adds "1 row not timed" when above zero. */
  untimedCount?: number;
};

/** Splits a translated sentence around one figure so the figure can be a Metric. */
function WithMetric({ text, value }: { text: string; value: string }) {
  const [before, after = ''] = text.split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{value}</Metric>
      {after}
    </>
  );
}

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <Eyebrow>{label}</Eyebrow>
      <p className="m-0 text-body text-foreground">{children}</p>
    </div>
  );
}

/** Planned start, length and end, the timed rows, and where the rows sit against the plan. */
export function PlanStrip({ anchor, plannedMinutes, rows, totalSeconds, delta, untimedCount = 0 }: Props) {
  const { t } = useTranslation('runOfShow');
  const strip = planStrip({ anchor, plannedMinutes, rows });
  const notSet = t('plan.notSet');
  const value = (v: string | null) => (v === null ? notSet : <Metric size="body" className="font-semibold">{v}</Metric>);

  let tone: Tone = 'neutral';
  let pill: React.ReactNode = t('plan.noPlan');
  if (delta !== null) {
    if (delta.state === 'on') {
      tone = 'confirmed';
      pill = t('plan.on');
    } else {
      // Under plan is good news; over plan is the risk.
      tone = delta.state === 'over' ? 'risk' : 'confirmed';
      pill = (
        <WithMetric
          text={t(`plan.${delta.state}`, { duration: '\u0000' })}
          value={formatDuration(delta.deltaSeconds)}
        />
      );
    }
  }

  return (
    <Card className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 md:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.6fr)]">
      <Cell label={t('plan.start')}>{value(strip.plannedStart)}</Cell>
      <Cell label={t('plan.length')}>
        {value(strip.plannedLengthSeconds === null ? null : formatDuration(strip.plannedLengthSeconds))}
      </Cell>
      <Cell label={t('plan.end')}>{value(strip.plannedEnd)}</Cell>
      <Cell label={t('plan.rows')}>
        <WithMetric text={t('plan.timedRows', { count: '\u0000' as unknown as number })} value={String(strip.timedRows)} />
      </Cell>
      <div className="col-span-2 min-w-0 space-y-1 md:col-span-1">
        <StatusPill tone={tone}>{pill}</StatusPill>
        <p className="m-0 text-control text-muted-foreground">
          <WithMetric text={t('plan.addsUp', { duration: '\u0000' })} value={formatDuration(totalSeconds)} />
        </p>
        {untimedCount > 0 && (
          <p className="m-0 text-control">
            <UntimedText count={untimedCount} />
          </p>
        )}
      </div>
    </Card>
  );
}
