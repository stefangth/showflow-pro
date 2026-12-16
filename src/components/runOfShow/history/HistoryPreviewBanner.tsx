import { History } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import type { RunOfShowVersion } from '@/data/runOfShow';
import { formatTimeShort } from '@/lib/dates';
import { versionTime } from '@/lib/runOfShow/history';

export type HistoryPreviewBannerProps = {
  /** The selected entry. Without hasAfter it is the sheet as it is now: no restore. */
  version: Pick<RunOfShowVersion, 'kind' | 'createdAt' | 'lastEditAt' | 'hasAfter'>;
  onBack: () => void;
  onRestore: () => void;
};

/** The tinted band above the grid while an entry is selected in History. */
export function HistoryPreviewBanner({ version, onBack, onRestore }: HistoryPreviewBannerProps) {
  const { t } = useTranslation('runOfShow');
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-card border border-border bg-accent-tint px-4 py-2.5 sm:flex-row sm:items-center sm:gap-3"
      data-testid="history-preview-banner"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <History className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
        <p className="m-0 min-w-0 flex-1 text-body text-foreground">
          {version.hasAfter ? (
            <Trans
              t={t}
              i18nKey="history.viewing"
              values={{ time: formatTimeShort(versionTime(version)) }}
              components={{ m: <Metric className="text-body">{null}</Metric> }}
            />
          ) : (
            t('history.current')
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        <Button type="button" variant="outline" size="sm" onClick={onBack}>
          {t('history.backToNow')}
        </Button>
        {version.hasAfter && (
          <Button type="button" size="sm" onClick={onRestore}>
            {t('history.restore')}
          </Button>
        )}
      </div>
    </div>
  );
}
