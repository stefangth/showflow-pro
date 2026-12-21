import { useTranslation } from 'react-i18next';
import { Metric } from '@/components/ui/metric';
import { formatWallClock } from '@/lib/dates';
import type { SectionSpan } from '@/lib/runOfShow/sections';
import { cn } from '@/lib/utils';
import { spineTone } from './gridLayout';

/** A block narrower than this share of the total shows its name only, no start time. */
const CLOCK_MIN_SHARE = 0.12;

/**
 * The spine: one bar with a part per section, sized by its timed length, so the shape of the
 * running order reads at a glance. With `onJump` each part is a button that scrolls to its
 * section. Renders nothing until the sheet has at least one section with time in it.
 */
export function ShowSpine({
  spans,
  onJump,
  className,
}: {
  spans: readonly SectionSpan[];
  onJump?: (sectionId: string) => void;
  className?: string;
}) {
  const { t } = useTranslation('runOfShow');
  const total = spans.reduce((sum, s) => sum + s.seconds, 0);
  if (total === 0 || !spans.some((s) => s.id !== null)) return null;

  return (
    <ol aria-label={t('spine.label')} className={cn('m-0 flex list-none gap-1 p-0', className)}>
      {spans.map((s, i) => {
        if (s.seconds === 0) return null;
        const share = s.seconds / total;
        const title = s.id === null ? t('spine.untitled') : s.title;
        const body = (
          <>
            <span aria-hidden="true" className={cn('block h-2 rounded-chip', spineTone(i))} />
            <span className="flex items-baseline gap-1.5 overflow-hidden whitespace-nowrap text-caption">
              {s.id !== null && <span className="font-semibold text-foreground">{s.title}</span>}
              {s.startClock !== null && share >= CLOCK_MIN_SHARE && (
                <Metric className="text-caption text-muted-foreground">
                  {formatWallClock(s.startClock)}
                </Metric>
              )}
            </span>
          </>
        );
        return (
          <li key={s.id ?? 'start'} className="min-w-0" style={{ flex: `${s.seconds} 1 0` }} title={title}>
            {onJump && s.id !== null ? (
              <button
                type="button"
                onClick={() => onJump(s.id as string)}
                aria-label={t('spine.jump', { title })}
                className="flex w-full flex-col gap-1.5 rounded-chip text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {body}
              </button>
            ) : (
              <span className="flex flex-col gap-1.5">{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
