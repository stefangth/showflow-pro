import { TONES, type Tone } from '@/components/ui/tones';
import { cn } from '@/lib/utils';
import type { DiffTone } from '@/lib/runOfShow/actuals';

const pct = (share: number) => `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`;

/**
 * Early bars grow left of the centre line, late bars right. The number beside it carries the meaning.
 * Early is grey and over is amber, so the eye goes to overruns.
 */
export function DiffBar({ earlyShare, lateShare, tone }: { earlyShare: number; lateShare: number; tone: DiffTone }) {
  const dot = TONES[tone as Tone].dot;
  const early = cn('h-2.5 rounded-l-chip', TONES.neutral.dot);
  return (
    <span aria-hidden="true" className="flex h-5 min-w-0 flex-1 items-center">
      <span className="flex min-w-0 flex-1 justify-end">
        <span data-bar="early" className={early} style={{ width: pct(earlyShare) }} />
      </span>
      <span data-bar="centre" className="h-5 w-0.5 bg-border" />
      <span className="flex min-w-0 flex-1">
        <span data-bar="late" className={cn('h-2.5 rounded-r-chip', dot)} style={{ width: pct(lateShare) }} />
      </span>
    </span>
  );
}
