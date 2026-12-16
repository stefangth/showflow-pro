import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Metric } from '@/components/ui/metric';
import type { RunOfShowTemplate } from '@/data/runOfShow';
import { formatDuration } from '@/lib/runOfShow/timing';
import { cn } from '@/lib/utils';

type Props = {
  templates: RunOfShowTemplate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onStart: (template: RunOfShowTemplate) => void;
  disabled?: boolean;
};

/**
 * The Template tab of Start from: one tile per template (name, rows and length, its
 * department columns) and one primary action for the selected tile.
 */
export function TemplatePicker({ templates, selectedId, onSelect, onStart, disabled = false }: Props) {
  const { t } = useTranslation('runOfShow');
  const selected = templates.find((tpl) => tpl.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <div
        role="group"
        aria-label={t('templates.tilesLabel')}
        className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
      >
        {templates.map((tpl) => {
          const active = tpl.id === selectedId;
          return (
            <button
              key={tpl.id}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onSelect(tpl.id)}
              className={cn(
                'flex min-w-0 flex-col items-start gap-2 rounded-card border border-border bg-card p-4 text-left transition-colors hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                active && 'ring-2 ring-primary',
              )}
            >
              <span className="w-full truncate text-body font-semibold">{tpl.name}</span>
              <span className="text-xs text-muted-foreground">
                <Metric className="text-xs">{t('copy.rowCount', { count: tpl.rowCount })}</Metric>
                {' · '}
                <Metric className="text-xs">{formatDuration(tpl.totalSeconds)}</Metric>
              </span>
              {tpl.columnLabels.length > 0 && (
                <span className="flex flex-wrap gap-1">
                  {tpl.columnLabels.map((label, i) => (
                    <Badge key={`${i}-${label}`} variant="neutral">
                      {label}
                    </Badge>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <Button type="button" disabled={disabled} onClick={() => onStart(selected)}>
          {t('templates.startFrom', { name: selected.name })}
        </Button>
      )}
    </div>
  );
}
