import { useId } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Eyebrow } from '@/components/ui/eyebrow';
import { Label } from '@/components/ui/label';
import { Metric } from '@/components/ui/metric';
import { Switch } from '@/components/ui/switch';
import type { DisplayColumn } from '@/lib/runOfShow/columns';
import { linkColumnCount, linkColumnRows, type LinkColumnState } from '@/lib/runOfShow/linkColumns';
import { cn } from '@/lib/utils';

type Props = {
  /** `allColumns(sheet, labels, true)`: every column in sheet order, hidden ones included. */
  all: DisplayColumn[];
  /** The link's column keys (see src/lib/runOfShow/linkColumns.ts). */
  chosen: string[];
  onToggle: (key: string, on: boolean) => void;
};

const NOTE: Partial<Record<LinkColumnState, 'share.alwaysShown' | 'share.hiddenInSheet' | 'share.artistsNever'>> = {
  locked_on: 'share.alwaysShown',
  hidden_on_sheet: 'share.hiddenInSheet',
  locked_off: 'share.artistsNever',
};

/**
 * "What viewers see": one switch per column with the "N of M columns" count. Title is locked on,
 * Artists locked off, a column hidden on the sheet cannot be switched here. Used by the Share
 * dialog's create form and by the Columns dialog of a live link.
 */
export function ShareLinkColumnsList({ all, chosen, onToggle }: Props) {
  const { t } = useTranslation('runOfShow');
  const idBase = useId();
  const rows = linkColumnRows(all, chosen);
  const { shown, total } = linkColumnCount(all, chosen);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <Eyebrow>{t('share.whatViewersSee')}</Eyebrow>
        <span className="text-control text-muted-foreground" data-testid="share-column-count">
          <Trans
            i18nKey="share.columnCount"
            ns="runOfShow"
            count={total}
            values={{ shown }}
            components={{ m: <Metric size="body">{null}</Metric> }}
          />
        </span>
      </div>
      <ul className="m-0 list-none space-y-1 p-0">
        {rows.map((row) => {
          const id = `${idBase}-${row.key}`;
          const note = NOTE[row.state];
          const editable = row.state === 'on' || row.state === 'off';
          const checked = row.state === 'on' || row.state === 'locked_on';
          return (
            <li
              key={row.key}
              data-key={row.key}
              className={cn(
                'flex items-center justify-between gap-3 rounded-control px-2 py-1.5',
                row.state === 'locked_off' && 'bg-well-tint',
              )}
            >
              <div className="min-w-0">
                <Label htmlFor={id} className="text-control">
                  {row.label}
                </Label>
                {note && <p className="m-0 text-control text-muted-foreground">{t(note)}</p>}
              </div>
              <Switch
                id={id}
                checked={checked}
                disabled={!editable}
                onCheckedChange={(on) => onToggle(row.key, on)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
