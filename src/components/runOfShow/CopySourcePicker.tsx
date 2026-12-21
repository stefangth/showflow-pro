import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Metric } from '@/components/ui/metric';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { StatusPill } from '@/components/ui/status-pill';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { formatDateWithWeekday } from '@/lib/dates';

type Props = {
  /** Newest first, as the RPC returns them. */
  sources: RunOfShowCopySource[];
  onPick: (source: RunOfShowCopySource) => void;
  disabled?: boolean;
  /** The trigger label. Defaults to "Pick another date"; Task 4 passes "Replace from another date". */
  label?: string;
  variant?: 'secondary' | 'outline';
};

/** The searchable list of dates a running order can be copied from. */
export function CopySourceList({ sources, onPick }: { sources: RunOfShowCopySource[]; onPick: (source: RunOfShowCopySource) => void }) {
  const { t } = useTranslation('runOfShow');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? sources.filter((s) =>
        `${formatDateWithWeekday(s.date)} ${s.venue ?? ''}`.toLowerCase().includes(needle),
      )
    : sources;
  return (
    <>
      <p className="m-0 border-b border-border px-3 py-2 text-caption text-muted-foreground">
        {t('copy.pickerHint')}
      </p>
      <Command shouldFilter={false} label={t('copy.pickerLabel')} aria-label={t('copy.pickerLabel')}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder={t('copy.pickerLabel')}
          aria-label={t('copy.pickerLabel')}
        />
        <CommandList aria-label={t('copy.pickerLabel')}>
          <CommandGroup>
            {shown.map((s) => (
              <CommandItem
                key={s.sheetId}
                value={s.sheetId}
                onSelect={() => onPick(s)}
                className="flex items-center justify-between gap-3 text-control"
              >
                <span className="min-w-0">
                  <span className="block truncate">{formatDateWithWeekday(s.date)}</span>
                  <span className="block truncate text-caption text-muted-foreground">
                    {s.venue || t('copy.noVenue')}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {s.status === 'cancelled' && <StatusPill tone="neutral">{t('copy.cancelled')}</StatusPill>}
                  <Metric>{t('copy.rowCount', { count: s.rowCount })}</Metric>
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
    </>
  );
}

/** The dates a running order can be copied from: date, venue, row count, a Cancelled pill. */
export function CopySourcePicker({ sources, onPick, disabled = false, label, variant = 'outline' }: Props) {
  const { t } = useTranslation('runOfShow');
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant={variant} disabled={disabled}>
          {label ?? t('copy.pickAnother')}
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[360px] p-0">
        <CopySourceList
          sources={sources}
          onPick={(s) => {
            setOpen(false);
            onPick(s);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
