import { format } from 'date-fns';

import { dfLocale, parseDateOnly } from '@/lib/dates';
import type { ActualRun } from '@/lib/runOfShow/actuals';
import { clockIn, dateKeyIn } from '@/lib/timeZones';

/** "Fri 19 Dec, 19:31": the run's first start in the date's zone. Shared by the run picker and the export. */
export function runWhenLabel(run: ActualRun, zone: string): string {
  const at = new Date(run.startedAt);
  const day = format(parseDateOnly(dateKeyIn(zone, at)), 'EEE d MMM', { locale: dfLocale() });
  return `${day}, ${clockIn(zone, at)}`;
}

/** The calendar day the run started on, in the date's zone (YYYY-MM-DD). */
export const runDayKey = (run: ActualRun, zone: string): string => dateKeyIn(zone, new Date(run.startedAt));
