import { AlertCircle, Bookmark } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Metric } from '@/components/ui/metric';
import { Skeleton } from '@/components/ui/skeleton';
import type { RunOfShowVersion } from '@/data/runOfShow';
import { useRunOfShowVersions } from '@/hooks/useRunOfShow';
import { groupVersionsByDay } from '@/lib/runOfShow/history';
import type { RunOfShowColumn } from '@/types';
import { HistoryEntry } from './HistoryEntry';

/** list_run_of_show_versions returns at most this many entries. */
export const HISTORY_LIMIT = 200;

export type HistoryPanelProps = {
  sheetId: string;
  /** The sheet's current department columns, to label cell changes. */
  columns: Pick<RunOfShowColumn, 'key' | 'label'>[];
  /** The sheet's updated_at: a change refetches the list. */
  refreshKey: string | undefined;
  selectedId: string | null;
  onSelect: (version: RunOfShowVersion) => void;
  onSave: () => void;
  /** The "History" heading; focusable so focus can land here when a preview ends. */
  headingRef?: React.Ref<HTMLHeadingElement>;
};

/** The History column beside the sheet: entries grouped by day, newest first. */
export function HistoryPanel({
  sheetId,
  columns,
  refreshKey,
  selectedId,
  onSelect,
  onSave,
  headingRef,
}: HistoryPanelProps) {
  const { t, i18n } = useTranslation('runOfShow');
  const versions = useRunOfShowVersions(sheetId, refreshKey);

  let body: React.ReactNode;
  if (versions.isLoading) {
    body = (
      <div className="space-y-2 p-3" data-testid="history-loading">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (versions.isError) {
    body = (
      <div className="p-3">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{t('history.loadError')}</AlertDescription>
        </Alert>
      </div>
    );
  } else if ((versions.data ?? []).length === 0) {
    body = (
      <div className="px-3 py-2">
        <EmptyState
          size="inline"
          title={t('history.emptyTitle')}
          body={t('history.emptyBody')}
          reason="History fills in by itself as people edit; there is nothing to start."
        />
      </div>
    );
  } else {
    const list = versions.data ?? [];
    const groups = groupVersionsByDay(list, new Date(), i18n.language);
    body = (
      <div className="space-y-3 py-2">
        {groups.map((group) => (
          <section key={group.dayLabel} className="space-y-0.5">
            <Eyebrow className="px-3 pb-1">
              {group.dayLabel === 'today'
                ? t('history.today')
                : group.dayLabel === 'yesterday'
                  ? t('history.yesterday')
                  : group.dayLabel}
            </Eyebrow>
            {group.items.map((v) => (
              <HistoryEntry
                key={v.id}
                version={v}
                columns={columns}
                selected={v.id === selectedId}
                onSelect={onSelect}
              />
            ))}
          </section>
        ))}
        {list.length >= HISTORY_LIMIT && (
          <p className="m-0 px-3 text-caption text-muted-foreground" data-testid="history-capped">
            <Trans
              t={t}
              i18nKey="history.capped"
              values={{ count: HISTORY_LIMIT }}
              components={{ m: <Metric className="text-caption">{null}</Metric> }}
            />
          </p>
        )}
      </div>
    );
  }

  return (
    <aside
      aria-label={t('history.title')}
      className="min-w-0 overflow-hidden rounded-card border border-border bg-card"
      data-testid="history-panel"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 ref={headingRef} tabIndex={-1} className="m-0 text-body font-semibold focus:outline-none">
          {t('history.title')}
        </h2>
        <Button type="button" variant="secondary" size="sm" onClick={onSave}>
          <Bookmark aria-hidden="true" />
          {t('history.save')}
        </Button>
      </div>
      {body}
    </aside>
  );
}
