import type { RunOfShowSheetSummary } from '@/data/runOfShow';
import { planDelta } from '@/lib/runOfShow/timing';

export type { RunOfShowSheetSummary };

/** Which run of show button a date card shows. `null` shows none. */
export type RunOfShowActionKind = 'create' | 'edit' | 'view';

/**
 * What the date cards (Day detail, Agenda row, Waiting on you card) need to offer the run of
 * show button. Passed down only when the `run_of_show` entitlement is on and the viewer is an
 * admin or Production Team member; absent, every surface renders exactly as without the module.
 */
export interface RunOfShowCardContext {
  summaries: ReadonlyMap<string, RunOfShowSheetSummary>;
  /** Admins always; Production Team with the `edit_run_of_show` right. */
  canEdit: boolean;
  onOpen: (showDateId: string) => void;
}

/**
 * Create when the date has no sheet or an empty one and the viewer may edit; Edit once rows
 * exist; View for a reader once rows exist; nothing for a reader before that.
 */
export function runOfShowAction(
  summary: Pick<RunOfShowSheetSummary, 'rowCount'> | undefined,
  canEdit: boolean,
): RunOfShowActionKind | null {
  const hasRows = (summary?.rowCount ?? 0) > 0;
  if (canEdit) return hasRows ? 'edit' : 'create';
  return hasRows ? 'view' : null;
}

/** The button a date card shows for this date, or null (reader before any rows). */
export function runOfShowKindFor(ctx: RunOfShowCardContext, showDateId: string): RunOfShowActionKind | null {
  return runOfShowAction(ctx.summaries.get(showDateId), ctx.canEdit);
}

export type RunOfShowStatus =
  | { kind: 'notStarted' }
  | { kind: 'rows'; rowCount: number; totalSeconds: number; plan: ReturnType<typeof planDelta> };

/** The Day detail status line: "Not started", or rows, total and (with a planned length) the plan. */
export function runOfShowStatus(
  summary: RunOfShowSheetSummary | undefined,
  plannedMinutes: number | null | undefined,
): RunOfShowStatus {
  if (!summary || summary.rowCount === 0) return { kind: 'notStarted' };
  return {
    kind: 'rows',
    rowCount: summary.rowCount,
    totalSeconds: summary.totalSeconds,
    plan: planDelta(summary.totalSeconds, plannedMinutes ?? null),
  };
}

export function summariesById(summaries: readonly RunOfShowSheetSummary[]): Map<string, RunOfShowSheetSummary> {
  return new Map(summaries.map((s) => [s.showDateId, s]));
}
