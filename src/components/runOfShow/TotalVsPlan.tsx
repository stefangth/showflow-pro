import { useTranslation } from 'react-i18next';
import { Metric } from '@/components/ui/metric';
import { formatDuration, type planDelta } from '@/lib/runOfShow/timing';

type Props = { totalSeconds: number; delta: ReturnType<typeof planDelta> };

/** "Total 1:05:00" plus how it sits against the planned length. Every number is a Metric. */
export function TotalVsPlan({ totalSeconds, delta }: Props) {
  const { t } = useTranslation('runOfShow');
  // The label sentence carries the duration; split on the placeholder so the figure is a Metric.
  const [before, after = ''] = t('total.label', { duration: '\u0000' }).split('\u0000');
  return (
    <p className="m-0 flex flex-wrap items-baseline gap-x-3 text-control text-foreground">
      <span>
        {before}
        <Metric size="body" className="font-semibold">{formatDuration(totalSeconds)}</Metric>
        {after}
      </span>
      <span className="text-muted-foreground">
        {delta === null ? (
          t('total.noPlan')
        ) : delta.state === 'on' ? (
          t('total.on')
        ) : (
          <PlanText state={delta.state} seconds={delta.deltaSeconds} />
        )}
      </span>
    </p>
  );
}

function PlanText({ state, seconds }: { state: 'over' | 'under'; seconds: number }) {
  const { t } = useTranslation('runOfShow');
  const [before, after = ''] = t(`total.${state}`, { duration: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      <Metric size="body">{formatDuration(seconds)}</Metric>
      {after}
    </>
  );
}
