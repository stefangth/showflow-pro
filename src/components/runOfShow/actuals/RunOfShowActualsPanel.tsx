import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRunOfShowActuals } from '@/hooks/useRunOfShowActuals';
import { buildActuals, runPlannedStartMs, type ActualRun } from '@/lib/runOfShow/actuals';
import type { LiveRow } from '@/lib/runOfShow/live';
import { ExportActualsMenu } from './ExportActualsMenu';
import { runDayKey, runWhenLabels } from './runWhen';
import { ActualsSummary } from './ActualsSummary';
import { ActualsVerdict } from './ActualsVerdict';
import { ActualsTable } from './ActualsTable';

type View = 'plan' | 'actual';

export type ActualsPanel = {
  /** True while the page shows Actual vs plan instead of the editor or read view. */
  active: boolean;
  /** The Plan / Actual vs plan switch and the run picker; null when there is nothing to switch to. */
  controls: ReactNode;
  /** The Actual vs plan download menu for the toolbar's action group; null unless active. */
  exportControl: ReactNode;
  /** The summary and the table of the chosen run; null unless active. */
  content: ReactNode;
  /** "called by Anna K." for the latest run, appended to the header sub-line; null otherwise. */
  callerLabel: string | null;
};

/**
 * Actual vs plan for the run of show page (admins and the production team only). The page mounts
 * the pieces: `controls` in the header's view group, `exportControl` in its action group, `content` in place of the editor, `callerLabel` on
 * the header sub-line. Read only; the view is page state and starts on Plan.
 */
export function useRunOfShowActualsPanel(a: {
  sheetId: string | null;
  /** Entitlement on and an admin or producer. */
  enabled: boolean;
  /** The sheet is live or paused: the live bar owns the header then. */
  running: boolean;
  showDate: string;
  showTitle: string;
  venue: string | null;
  sessions: (string | null)[];
  zone: string;
  viewerZone: string;
  sheetRows: LiveRow[];
  plannedMinutes: number | null;
}): ActualsPanel {
  const { t } = useTranslation('runOfShow');
  const { runs, latest } = useRunOfShowActuals({
    sheetId: a.sheetId,
    enabled: a.enabled,
    running: a.running,
    showDate: a.showDate,
    zone: a.zone,
  });
  const [view, setView] = useState<View>('plan');
  const [pickedRunId, setPickedRunId] = useState<string | null>(null);

  // A sheet that goes live or paused returns to Plan, so End show does not land on Actual.
  // Adjusted during render (not in an effect) so no frame shows Actual after End show.
  const [wasRunning, setWasRunning] = useState(a.running);
  if (wasRunning !== a.running) {
    setWasRunning(a.running);
    if (a.running) setView('plan');
  }

  const available = a.enabled && !a.running && runs.length > 0;
  const run = runs.find((r) => r.runId === pickedRunId) ?? runs[0] ?? null;
  const active = available && view === 'actual' && !!run;

  const built = useMemo(() => {
    if (!active || !run) return null;
    const plannedStartMs = runPlannedStartMs(run, {
      latest: { runId: latest?.runId ?? null, plannedStartAt: latest?.plannedStartAt ?? null },
      showDate: a.showDate,
      zone: a.zone,
      sessions: a.sessions,
    });
    return buildActuals({ run, sheetRows: a.sheetRows, plannedStartMs, plannedMinutes: a.plannedMinutes });
  }, [active, run, latest, a.showDate, a.zone, a.sessions, a.sheetRows, a.plannedMinutes]);

  const whenLabels = runWhenLabels(runs, a.zone);
  const label = (r: ActualRun, i: number) =>
    t('actuals.runLabel', {
      runKind: r.kind === 'show' ? t('actuals.runShow') : t('actuals.runRehearsal'),
      when: whenLabels[i],
    });

  const callerLabel =
    active && run && latest?.runId === run.runId && latest.callerName
      ? t('actuals.calledBy', { name: latest.callerName })
      : null;

  const controls = available ? (
    <>
      <SegmentedControl<View>
        value={view}
        onChange={setView}
        options={[
          { value: 'plan', label: t('actuals.switchPlan') },
          { value: 'actual', label: t('actuals.switchActual') },
        ]}
      />
      {runs.length > 1 && run && (
        <Select value={run.runId} onValueChange={setPickedRunId}>
          <SelectTrigger aria-label={t('actuals.runPicker')} className="h-9 w-auto min-w-48 text-control">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {runs.map((r, i) => (
              <SelectItem key={r.runId} value={r.runId}>
                {label(r, i)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </>
  ) : null;

  const exportControl =
    active && built && run ? (
      <ExportActualsMenu
        showTitle={a.showTitle}
        dateIso={a.showDate}
        venue={a.venue}
        run={run}
        rows={built.rows}
        summary={built.summary}
        zone={a.zone}
        calledBy={callerLabel}
        sharesDay={runs.some((r) => r.runId !== run.runId && runDayKey(r, a.zone) === runDayKey(run, a.zone))}
      />
    ) : null;

  const content =
    active && built ? (
      <div className="space-y-4">
        <ActualsVerdict summary={built.summary} />
        <ActualsSummary
          summary={built.summary}
          venueZone={a.zone}
          viewerZone={a.viewerZone}
          runKind={run?.kind}
        />
        <ActualsTable rows={built.rows} venueZone={a.zone} />
      </div>
    ) : null;

  return { active, controls, exportControl, content, callerLabel };
}
