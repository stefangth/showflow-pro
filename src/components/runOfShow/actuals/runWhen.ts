import { format } from 'date-fns';

import { dfLocale, formatClockIn, parseDateOnly } from '@/lib/dates';
import { formatWeekdayDayMonth } from '@/lib/dateLabels';
import type { ActualRun } from '@/lib/runOfShow/actuals';
import { clockIn, dateKeyIn } from '@/lib/timeZones';

/** "Fri 19 Dec, 19:31": the run's first start in the date's zone, fixed 24 hour form for the export. */
export function runWhenLabel(run: ActualRun, zone: string, seconds = false): string {
  const at = new Date(run.startedAt);
  const day = format(parseDateOnly(dateKeyIn(zone, at)), 'EEE d MMM', { locale: dfLocale() });
  return `${day}, ${clockIn(zone, at, seconds)}`;
}

/** The run picker's on-screen label: the same moment in the viewer's date and clock format. */
function runWhenDisplay(run: ActualRun, zone: string, seconds = false): string {
  const at = new Date(run.startedAt);
  const day = formatWeekdayDayMonth(parseDateOnly(dateKeyIn(zone, at)));
  return `${day}, ${formatClockIn(zone, at, seconds)}`;
}

/**
 * The run picker's time labels, one per run in the same order. Two runs of the same kind
 * that started in the same minute would read the same, so those get seconds.
 */
export function runWhenLabels(runs: ActualRun[], zone: string): string[] {
  const minute = runs.map((r) => `${r.kind}|${runWhenLabel(r, zone)}`);
  return runs.map((r, i) =>
    runWhenDisplay(r, zone, minute.some((m, j) => j !== i && m === minute[i])),
  );
}

/** The calendar day the run started on, in the date's zone (YYYY-MM-DD). */
export const runDayKey = (run: ActualRun, zone: string): string => dateKeyIn(zone, new Date(run.startedAt));
