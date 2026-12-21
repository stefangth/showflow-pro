import { formatClockIn } from '@/lib/dates';
import { useTranslation } from 'react-i18next';

import { Card } from '@/components/ui/card';
import { Metric } from '@/components/ui/metric';
import { TONES } from '@/components/ui/tones';
import { cn } from '@/lib/utils';
import { zonesDiffer } from '@/lib/timeZones';
import { formatDuration } from '@/lib/runOfShow/timing';
import { formatDiff, isOnTime, type ActualSummary } from '@/lib/runOfShow/actuals';
import { MARK, WithMetric } from '../live/WithMetric';
import { venueClock } from '../live/useLiveClock';

function Cell({
  label,
  value,
  sub,
  extra,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  extra?: React.ReactNode;
}) {
  return (
    <div data-cell className="border-r border-border px-4 py-3 last:border-r-0">
      <div className="text-caption text-muted-foreground">{label}</div>
      <div className="mt-0.5">{value}</div>
      <div data-sub className="text-caption text-muted-foreground">
        {sub}
      </div>
      {extra && <div className="text-caption text-muted-foreground">{extra}</div>}
    </div>
  );
}

export function ActualsSummary({
  summary,
  venueZone,
  viewerZone,
  runKind = 'show',
}: {
  summary: ActualSummary;
  venueZone: string;
  viewerZone: string;
  /** The run's kind: a rehearsal's length tile says so. */
  runKind?: 'show' | 'rehearsal';
}) {
  const { t } = useTranslation('runOfShow');
  const differs = zonesDiffer(venueZone, viewerZone, new Date(summary.startedMs));
  const yourTime = (ms: number) => (
    <WithMetric text={t('actuals.yourTime', { time: MARK })} value={formatClockIn(viewerZone, new Date(ms), true)} />
  );
  const planned = (text: string) => <WithMetric text={t('actuals.planned', { time: MARK })} value={text} />;
  // Values stay neutral: the verdict line and the amber overrun say what went wrong.
  const big = (text: string) => <Metric size="lg">{text}</Metric>;

  const startDiff = Math.round((summary.startedMs - summary.plannedStartMs) / 1000);
  const startedSub = isOnTime(startDiff) ? (
    planned(venueClock(summary.plannedStartMs, venueZone))
  ) : (
    <WithMetric
      text={`${t('actuals.planned', { time: MARK })} · ${t(startDiff > 0 ? 'actuals.lateBy' : 'actuals.early', { duration: MARK })}`}
      value={[venueClock(summary.plannedStartMs, venueZone), formatDiff(startDiff).text]}
    />
  );

  const lengthDiff = summary.lengthSeconds - summary.plannedLengthSeconds;
  const lengthSub =
    lengthDiff > 0 && !isOnTime(lengthDiff) ? (
      <span className={cn('font-medium', TONES.waiting.fg)}>
        <WithMetric
          text={t('actuals.lengthOver', { duration: MARK, planned: MARK })}
          value={[formatDiff(lengthDiff).text, formatDuration(summary.plannedLengthSeconds)]}
          className={TONES.waiting.fg}
        />
      </span>
    ) : (
      planned(formatDuration(summary.plannedLengthSeconds))
    );

  return (
    <Card aria-label={t('actuals.summary')} role="region" className="grid grid-cols-2 overflow-hidden md:grid-cols-4">
      <Cell
        label={t('actuals.started')}
        value={big(venueClock(summary.startedMs, venueZone))}
        sub={startedSub}
        extra={differs ? yourTime(summary.startedMs) : undefined}
      />
      <Cell
        label={t('actuals.ended')}
        value={big(venueClock(summary.endedMs, venueZone))}
        sub={planned(venueClock(summary.plannedEndMs, venueZone))}
        extra={differs ? yourTime(summary.endedMs) : undefined}
      />
      <Cell
        label={runKind === 'rehearsal' ? t('actuals.lengthRehearsal') : t('actuals.length')}
        value={big(formatDuration(summary.lengthSeconds))}
        sub={lengthSub}
      />
      <Cell
        label={t('actuals.longest')}
        value={
          summary.longest ? big(formatDuration(summary.longest.seconds)) : (
            <span className="text-2xl font-semibold text-foreground">{t('actuals.none')}</span>
          )
        }
        sub={summary.longest?.title}
      />
    </Card>
  );
}
