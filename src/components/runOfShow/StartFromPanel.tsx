import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Metric } from '@/components/ui/metric';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import type { RunOfShowCopySource, RunOfShowTemplate } from '@/data/runOfShow';
import {
  useCopyRunOfShow,
  useCopyRunOfShowFromTemplate,
  useEnsureRunOfShowSheet,
  useRunOfShowCopySources,
  useRunOfShowTemplates,
} from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';
import { runOfShowErrorKey } from '@/lib/runOfShow/errors';
import { CopySourcePicker } from './CopySourcePicker';
import { TemplatePicker } from './TemplatePicker';

export type StartFromMode = 'date' | 'template' | 'blank';

type Props = {
  showDateId: string;
  showTitle: string;
  /** The active org, for its templates. Null skips the templates. */
  orgId: string | null;
  /** The date's show, so its default template opens first. Null when unknown. */
  showId: string | null;
  /** True when an (empty) sheet already exists: the panel then has no "Start blank". */
  hasSheet: boolean;
  lang: 'en' | 'de';
  /**
   * The target gained rows after the panel loaded (run_of_show_copy_target_not_empty).
   * The page decides what to do with the source, for example open the replace confirm.
   */
  onTargetNotEmpty: (source: RunOfShowCopySource) => void;
  /** The same race for a template. */
  onTemplateTargetNotEmpty?: (template: RunOfShowTemplate) => void;
};

/** The templates with the default for this show first, the rest in list order (by name). */
export function sortTemplatesForShow(templates: RunOfShowTemplate[], showId: string | null): RunOfShowTemplate[] {
  if (!showId) return templates;
  const first = templates.filter((tpl) => tpl.defaultShowId === showId);
  return [...first, ...templates.filter((tpl) => tpl.defaultShowId !== showId)];
}

/**
 * Which tab Start from opens on (plan decision 10): the default template for this show,
 * else the suggested earlier date, else the first template, else Blank. A tab that is not
 * offered is skipped.
 */
export function defaultStartFromMode(args: {
  hasDefaultTemplate: boolean;
  hasSuggestion: boolean;
  hasTemplates: boolean;
  hasSources: boolean;
  canStartBlank: boolean;
}): StartFromMode | null {
  if (args.hasDefaultTemplate) return 'template';
  if (args.hasSuggestion) return 'date';
  if (args.hasTemplates) return 'template';
  if (args.canStartBlank) return 'blank';
  if (args.hasSources) return 'date';
  return null;
}

/**
 * What an editor sees on a date with no running order yet: start from an earlier date, a
 * template, or blank. Falls back to the plain empty state when there is nothing to copy from.
 */
export function StartFromPanel({
  showDateId,
  showTitle,
  orgId,
  showId,
  hasSheet,
  lang,
  onTargetNotEmpty,
  onTemplateTargetNotEmpty,
}: Props) {
  const { t } = useTranslation('runOfShow');
  const sources = useRunOfShowCopySources(showDateId);
  const templatesQuery = useRunOfShowTemplates(orgId);
  const copy = useCopyRunOfShow();
  const copyTemplate = useCopyRunOfShowFromTemplate();
  const ensure = useEnsureRunOfShowSheet();
  const busy = copy.isPending || ensure.isPending || copyTemplate.isPending;
  // Two clicks in one tick both see isPending false; the ref closes that gap until settle.
  const inFlight = useRef(false);
  const [pickedMode, setPickedMode] = useState<StartFromMode | null>(null);
  const [pickedTemplateId, setPickedTemplateId] = useState<string | null>(null);

  const templates = useMemo(
    () => sortTemplatesForShow(templatesQuery.isError ? [] : (templatesQuery.data ?? []), showId),
    [templatesQuery.isError, templatesQuery.data, showId],
  );

  if (sources.isLoading || templatesQuery.isLoading) {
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
  const startFromTemplate = (template: RunOfShowTemplate) => {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    copyTemplate.mutate(
      { showDateId, templateId: template.id, replace: false },
      {
        onSuccess: () => {
          toast.success(t('templates.started', { name: template.name }));
        },
        onError: (e: unknown) => {
          if (runOfShowErrorKey(e) === 'errors.copyNotEmpty') onTemplateTargetNotEmpty?.(template);
        },
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  };

  if (list.length === 0 && templates.length === 0) {
    if (hasSheet) return null;
    return (
      <EmptyState
        title={t('editor.emptyTitle')}
        body={t('editor.emptyBody')}
        action={{ label: t('editor.startBlank'), onClick: startBlank }}
      />
    );
  }

  const offered: StartFromMode[] = [
    ...(list.length > 0 ? (['date'] as const) : []),
    ...(templates.length > 0 ? (['template'] as const) : []),
    ...(!hasSheet ? (['blank'] as const) : []),
  ];
  const fallback = defaultStartFromMode({
    hasDefaultTemplate: !!showId && templates.some((tpl) => tpl.defaultShowId === showId),
    hasSuggestion: !!suggested,
    hasTemplates: templates.length > 0,
    hasSources: list.length > 0,
    canStartBlank: !hasSheet,
  });
  const mode = pickedMode && offered.includes(pickedMode) ? pickedMode : fallback;
  const selectedTemplateId =
    pickedTemplateId && templates.some((tpl) => tpl.id === pickedTemplateId) ? pickedTemplateId : (templates[0]?.id ?? null);

  const labels: Record<StartFromMode, string> = {
    date: t('templates.tabDate'),
    template: t('templates.tabTemplate'),
    blank: t('templates.tabBlank'),
  };

  return (
    <Card className="space-y-4 p-6" data-testid="start-from-panel">
      <div className="space-y-1">
        <p className="m-0 text-title-sm font-semibold">{t('templates.panelTitle')}</p>
        <p className="m-0 text-body text-muted-foreground">{t('templates.panelBody')}</p>
      </div>
      {offered.length > 1 && mode && (
        <SegmentedControl<StartFromMode>
          aria-label={t('templates.modeLabel')}
          value={mode}
          onChange={setPickedMode}
          options={offered.map((value) => ({ value, label: labels[value] }))}
        />
      )}
      {mode === 'date' && (
        <div className="space-y-4">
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
          <CopySourcePicker sources={list} onPick={copyFrom} disabled={busy} />
        </div>
      )}
      {mode === 'template' && (
        <TemplatePicker
          templates={templates}
          selectedId={selectedTemplateId}
          onSelect={setPickedTemplateId}
          onStart={startFromTemplate}
          disabled={busy}
        />
      )}
      {mode === 'blank' && (
        <div className="space-y-3">
          <p className="m-0 text-body text-muted-foreground">{t('templates.blankBody')}</p>
          <Button type="button" disabled={busy} onClick={startBlank}>
            {t('editor.startBlank')}
          </Button>
        </div>
      )}
    </Card>
  );
}
