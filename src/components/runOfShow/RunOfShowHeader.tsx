import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { formatDateWithWeekday } from '@/lib/dates';
import { termLabel } from '@/i18n/terms';
import { PlanStrip } from './live/PlanStrip';
import type { LiveRow } from '@/lib/runOfShow/live';
import type { planDelta } from '@/lib/runOfShow/timing';

export type RunOfShowSession = 1 | 2 | 3;

type Props = {
  showTitle: string;
  dateIso: string;
  venue: string | null;
  /** The sessions that have a time. The switch only shows for two or three. */
  sessions: RunOfShowSession[];
  session: RunOfShowSession;
  onSessionChange: (session: RunOfShowSession) => void;
  totalSeconds: number;
  delta: ReturnType<typeof planDelta>;
  /** The session's start clock and the date's planned length, for the plan strip. */
  anchor: string | null;
  plannedMinutes: number | null;
  rows: LiveRow[];
  /** Item rows left out of timing. */
  untimedCount?: number;
  /** "Copied from ...", already formatted. Editors only: the page passes nothing for readers. */
  copiedFromLabel?: string;
  /** A muted note under the title, e.g. who can read the sheet. Shares one line with copiedFromLabel. */
  note?: string;
  /** Extra header actions, shown beside the session switch. */
  extraActions?: ReactNode;
  /** Appended to the sub-line after the venue, e.g. "called by Anna K.". */
  callerLabel?: string;
  /** While the sheet is live: the live bar, shown in place of the plan strip. */
  live?: ReactNode;
  /** Hides the plan strip (Actual vs plan shows its own summary instead). */
  hidePlanStrip?: boolean;
};

/** Back link, title block, session switch and the plan strip (or the live bar while live). */
export function RunOfShowHeader({
  showTitle,
  dateIso,
  venue,
  sessions,
  session,
  onSessionChange,
  totalSeconds,
  delta,
  anchor,
  plannedMinutes,
  rows,
  untimedCount = 0,
  copiedFromLabel,
  note,
  extraActions,
  callerLabel,
  live,
  hidePlanStrip = false,
}: Props) {
  const { t, i18n } = useTranslation('runOfShow');
  const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
  const sub = [formatDateWithWeekday(dateIso), venue, callerLabel].filter(Boolean).join(' · ');
  const back = useRunOfShowBackLink();

  return (
    <div className="space-y-4">
      <Link
        to={back.to}
        className="inline-flex items-center gap-1.5 text-control text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        {t(back.labelKey)}
      </Link>
      {/* Stacked on narrow widths so the actions can wrap; beside the title from md up. */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:gap-4">
        <div className="min-w-0 flex-1">
          <PageHeader eyebrow={termLabel('runOfShow', lang)} title={showTitle} sub={sub} />
        </div>
        {(sessions.length > 1 || extraActions) && (
          <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:pt-1.5">
            {sessions.length > 1 && (
              <SegmentedControl
                aria-label={t('editor.sessions')}
                value={String(session)}
                onChange={(v) => onSessionChange(Number(v) as RunOfShowSession)}
                options={sessions.map((n) => ({ value: String(n), label: t('editor.session', { n }) }))}
              />
            )}
            {extraActions}
          </div>
        )}
      </div>
      {(copiedFromLabel || note) && (
        <p className="m-0 flex flex-wrap items-center gap-x-2 text-control text-muted-foreground">
          {copiedFromLabel && <span>{copiedFromLabel}</span>}
          {copiedFromLabel && note && <span aria-hidden="true">·</span>}
          {note && <span>{note}</span>}
        </p>
      )}
      {hidePlanStrip ? null : live ?? (
        <PlanStrip
          anchor={anchor}
          plannedMinutes={plannedMinutes}
          rows={rows}
          totalSeconds={totalSeconds}
          delta={delta}
          untimedCount={untimedCount}
        />
      )}
    </div>
  );
}
