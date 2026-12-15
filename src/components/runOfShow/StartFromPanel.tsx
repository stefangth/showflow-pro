import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Metric } from '@/components/ui/metric';
import { Skeleton } from '@/components/ui/skeleton';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useCopyRunOfShow, useEnsureRunOfShowSheet, useRunOfShowCopySources } from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';
import { runOfShowErrorKey } from '@/lib/runOfShow/errors';
import { CopySourcePicker } from './CopySourcePicker';

type Props = {
  showDateId: string;
  showTitle: string;
  /** True when an (empty) sheet already exists: the panel then has no "Start blank". */
  hasSheet: boolean;
  lang: 'en' | 'de';
  /**
   * The target gained rows after the panel loaded (run_of_show_copy_target_not_empty).
   * The page decides what to do with the source, for example open the replace confirm.
   */
  onTargetNotEmpty: (source: RunOfShowCopySource) => void;
};

/**
 * What an editor sees on a date with no running order yet: start from the suggested earlier
 * date, pick another one, or start blank. Falls back to the plain empty state when there is
 * nothing to copy from.
 */
export function StartFromPanel({ showDateId, showTitle, hasSheet, lang, onTargetNotEmpty }: Props) {
  const { t } = useTranslation('runOfShow');
  const sources = useRunOfShowCopySources(showDateId);
  const copy = useCopyRunOfShow();
  const ensure = useEnsureRunOfShowSheet();
  const busy = copy.isPending || ensure.isPending;
  // Two clicks in one tick both see isPending false; the ref closes that gap until settle.
  const inFlight = useRef(false);

  if (sources.isLoading) {
    if (hasSheet) return null;
    return <Skeleton className="h-24 w-full" data-testid="start-from-loading" />;
  }

  const list = sources.isError ? [] : (sources.data ?? []);
  const suggested = list.find((s) => s.suggested) ?? null;

  const startBlank = () => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    ensure.mutate(
      { showDateId, lang },
      {
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  };
  const copyFrom = (source: RunOfShowCopySource) => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    copy.mutate(
      { showDateId, sourceSheetId: source.sheetId, replace: false },
      {
        onSuccess: () => {
          toast.success(t('copy.copied'));
        },
        onError: (e: unknown) => {
          if (runOfShowErrorKey(e) === 'errors.copyNotEmpty') onTargetNotEmpty(source);
        },
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  };

  if (list.length === 0) {
    if (hasSheet) return null;
    return (
      <EmptyState
        title={t('editor.emptyTitle')}
        body={t('editor.emptyBody')}
        action={{ label: t('editor.startBlank'), onClick: startBlank }}
      />
    );
  }

  return (
    <Card className="space-y-4 p-6" data-testid="start-from-panel">
      {!hasSheet && (
        <div className="space-y-1">
          <p className="m-0 text-title-sm font-semibold">{t('editor.emptyTitle')}</p>
          <p className="m-0 text-body text-muted-foreground">{t('editor.emptyBody')}</p>
        </div>
      )}
      {suggested && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border p-4">
          <div className="min-w-0 space-y-0.5">
            <p className="m-0 text-body font-medium">
              {t('copy.suggestion', {
                showTitle,
                venueName: suggested.venue || t('copy.noVenue'),
                dateLabel: formatDateWithWeekday(suggested.date),
              })}
            </p>
            <Metric>{t('copy.rowCount', { count: suggested.rowCount })}</Metric>
          </div>
          <Button type="button" disabled={busy} onClick={() => copyFrom(suggested)}>
            {t('copy.useThis')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <CopySourcePicker sources={list} onPick={copyFrom} disabled={busy} />
        {!hasSheet && (
          <Button type="button" variant="secondary" disabled={busy} onClick={startBlank}>
            {t('editor.startBlank')}
          </Button>
        )}
      </div>
    </Card>
  );
}
