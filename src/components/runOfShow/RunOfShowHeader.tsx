import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useRunOfShowBackLink } from '@/hooks/useRunOfShowBackLink';
import { formatDateWithWeekday } from '@/lib/dates';
import { termLabel } from '@/i18n/terms';
import { TotalVsPlan } from './TotalVsPlan';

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
  delta: React.ComponentProps<typeof TotalVsPlan>['delta'];
};

/** Back link, title block, session switch and the total against the planned length. */
export function RunOfShowHeader({
  showTitle,
  dateIso,
  venue,
  sessions,
  session,
  onSessionChange,
  totalSeconds,
  delta,
}: Props) {
  const { t, i18n } = useTranslation('runOfShow');
  const lang = i18n.language?.startsWith('de') ? 'de' : 'en';
  const sub = [formatDateWithWeekday(dateIso), venue].filter(Boolean).join(' · ');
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
      <PageHeader
        eyebrow={termLabel('runOfShow', lang)}
        title={showTitle}
        sub={sub}
        actions={
          sessions.length > 1 ? (
            <SegmentedControl
              value={String(session)}
              onChange={(v) => onSessionChange(Number(v) as RunOfShowSession)}
              options={sessions.map((n) => ({ value: String(n), label: t('editor.session', { n }) }))}
            />
          ) : undefined
        }
      />
      <TotalVsPlan totalSeconds={totalSeconds} delta={delta} />
    </div>
  );
}
