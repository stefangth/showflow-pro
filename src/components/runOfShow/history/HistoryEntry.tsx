import { Flag, Star } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Metric } from '@/components/ui/metric';
import { TONES } from '@/components/ui/tones';
import type { RunOfShowVersion } from '@/data/runOfShow';
import { formatDateWithWeekday, formatTimeShort } from '@/lib/dates';
import { checkpointReasonKey, nameInitials, summaryClauses, versionTime } from '@/lib/runOfShow/history';
import type { RunOfShowColumn } from '@/types';
import { cn } from '@/lib/utils';

/** Times in the 13px title line and in the 12px muted line. */
const M = { m: <Metric size="body">{null}</Metric> };
const MC = { m: <Metric className="text-caption">{null}</Metric> };

type Props = {
  version: RunOfShowVersion;
  /** The sheet's current columns, for the column label of a cell change. */
  columns: Pick<RunOfShowColumn, 'key' | 'label'>[];
  selected: boolean;
  onSelect: (version: RunOfShowVersion) => void;
};

function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/** The round marker on the left: initials for edits, a flag for a checkpoint, a star for a named version. */
function EntryAvatar({ version, firstName }: { version: RunOfShowVersion; firstName: string | null }) {
  if (version.kind === 'session') {
    return (
      <Avatar className="h-7 w-7" aria-hidden="true">
        <AvatarFallback seed={firstName ?? version.id} className="text-caption">
          {nameInitials(firstName)}
        </AvatarFallback>
      </Avatar>
    );
  }
  const tone = version.kind === 'named' ? TONES.accent : TONES.waiting;
  const Icon = version.kind === 'named' ? Star : Flag;
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full', tone.bg, tone.fg)}
    >
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}

/** One history entry: a full-width button with a title line and a muted line under it. */
export function HistoryEntry({ version, columns, selected, onSelect }: Props) {
  const { t } = useTranslation('runOfShow');
  const time = formatTimeShort(versionTime(version));
  const someone = t('history.someone');
  const editors = version.editorNames.map((n) => n ?? someone);
  const firstName = version.kind === 'session' ? (version.editorNames[0] ?? null) : null;

  let title: React.ReactNode;
  let line: React.ReactNode;
  if (version.kind === 'session') {
    const name = editors[0] ?? someone;
    const titleKey =
      editors.length <= 1 ? 'history.entry.edits' : editors.length === 2 ? 'history.entry.editsTwo' : 'history.entry.editsMore';
    title = (
      <Trans
        t={t}
        i18nKey={titleKey}
        values={{ name, other: editors[1], time }}
        {...(editors.length > 2 ? { count: editors.length - 1 } : {})}
        components={M}
      />
    );
    const clauses = summaryClauses(version.summary, columns).map((c) => t(c.key, c.values));
    line = clauses.length > 0 ? capitalize(clauses.join(', ')) : t('history.entry.noChanges');
  } else if (version.kind === 'named') {
    title = version.label;
    line = (
      <Trans
        t={t}
        i18nKey="history.entry.savedBy"
        values={{ name: version.createdByName ?? someone, time }}
        components={MC}
      />
    );
  } else {
    title = <Trans t={t} i18nKey="history.entry.checkpoint" values={{ time }} components={M} />;
    const sourceDate = typeof version.meta.source_date === 'string' ? version.meta.source_date : null;
    const at = typeof version.meta.at === 'string' ? version.meta.at : null;
    line = (
      <Trans
        t={t}
        i18nKey={checkpointReasonKey(version.reason)}
        values={{
          date: sourceDate ? formatDateWithWeekday(sourceDate) : '',
          time: at ? formatTimeShort(at) : '',
        }}
        components={MC}
      />
    );
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(version)}
      data-testid={`history-entry-${version.id}`}
      className={cn(
        'flex w-full items-start gap-2.5 border-l-2 px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-accent-500 bg-accent-tint' : 'border-transparent hover:bg-hover-tint',
      )}
    >
      <EntryAvatar version={version} firstName={firstName} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-control font-medium text-foreground">{title}</span>
        <span className="block text-caption text-muted-foreground">{line}</span>
      </span>
    </button>
  );
}
