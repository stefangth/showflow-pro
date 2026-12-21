import { Fragment } from 'react';

import { Metric } from '@/components/ui/metric';

/** Placeholder passed to t() where a figure goes, so the figure can be rendered as a Metric. */
export const MARK = '\u0000';

/**
 * A translated sentence with its figures as Metrics. Pass `MARK` for each figure's
 * interpolation value, then the figures in the same order.
 */
export function WithMetric({
  text,
  value,
  size = 'body',
  className,
}: {
  text: string;
  value: string | number | ReadonlyArray<string | number>;
  size?: 'inline' | 'body' | 'plan';
  className?: string;
}) {
  const values = Array.isArray(value) ? value : [value];
  const parts = text.split(MARK);
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && i < values.length && (
            <Metric size={size} className={className}>
              {values[i]}
            </Metric>
          )}
        </Fragment>
      ))}
    </>
  );
}
