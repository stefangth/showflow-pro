import { useTranslation } from 'react-i18next';

import { TONES } from '@/components/ui/tones';
import { cn } from '@/lib/utils';
import { formatDiff, isOnTime, type ActualSummary } from '@/lib/runOfShow/actuals';
import { MARK, WithMetric } from '../live/WithMetric';

/**
 * One line above the summary that says how the run went: over (amber), under or to plan (grey),
 * which row took the most, and how many rows ran over or were skipped.
 */
export function ActualsVerdict({ summary }: { summary: ActualSummary }) {
  const { t } = useTranslation('runOfShow');
  const diff = summary.lengthSeconds - summary.plannedLengthSeconds;
  const over = diff > 0 && !isOnTime(diff);
  const under = diff < 0 && !isOnTime(diff);
  const duration = formatDiff(diff).text;

  const head = over ? (
    <WithMetric text={t('actuals.verdict.over', { duration: MARK })} value={duration} />
  ) : under ? (
    <WithMetric text={t('actuals.verdict.under', { duration: MARK })} value={duration} />
  ) : (
    t('actuals.verdict.onPlan')
  );

  const counts: { text: string; value: number }[] = [];
  if (summary.overCount > 0) {
    counts.push({ text: t('actuals.verdict.rowsOver', { count: summary.overCount, mark: MARK }), value: summary.overCount });
  }
  if (summary.skippedCount > 0) {
    const key = summary.overCount > 0 ? 'actuals.verdict.andSkipped' : 'actuals.verdict.rowsSkipped';
    counts.push({ text: t(key, { count: summary.skippedCount, mark: MARK }), value: summary.skippedCount });
  }

  return (
    <div
      role="status"
      aria-label={t('actuals.verdict.label')}
      data-verdict={over ? 'over' : under ? 'under' : 'on'}
      className={cn(
        'flex items-center gap-2.5 rounded-card px-4 py-3 text-body text-foreground',
        over ? TONES.waiting.bg : 'bg-well-tint',
      )}
    >
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-chip', over ? TONES.waiting.dot : TONES.neutral.dot)} />
      <span>
        <b className="font-semibold">{head}</b>
        {over && summary.longest && <> {t('actuals.verdict.most', { title: summary.longest.title })}</>}
        {counts.length > 0 && (
          <>
            {' '}
            <WithMetric text={`${counts.map((c) => c.text).join(', ')}.`} value={counts.map((c) => c.value)} />
          </>
        )}
      </span>
    </div>
  );
}
