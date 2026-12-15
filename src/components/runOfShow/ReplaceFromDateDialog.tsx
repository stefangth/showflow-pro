import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';
import { toast } from 'sonner';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useCopyRunOfShow } from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';

type Props = {
  showDateId: string;
  /** The date to copy from. The dialog is open exactly while this is set. */
  source: RunOfShowCopySource | null;
  /** Rows on this date right now: what the replace removes. */
  currentRowCount: number;
  /** True while the sheet is refetching: the row count may be stale, so Replace waits. */
  refreshing?: boolean;
  onClose: () => void;
};

/** Confirm before a copy replaces every row of this date. Nothing is written until Replace. */
export function ReplaceFromDateDialog({ showDateId, source, currentRowCount, refreshing = false, onClose }: Props) {
  const { t } = useTranslation('runOfShow');
  const copy = useCopyRunOfShow();
  // Keep the last source so the body does not blank while the dialog animates out.
  const [last, setLast] = useState<RunOfShowCopySource | null>(source);
  if (source && source !== last) setLast(source);
  const shown = source ?? last;
  const dateLabel = shown ? formatDateWithWeekday(shown.date) : '';

  return (
    <AlertDialog open={!!source} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('copy.replaceTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {shown
              ? currentRowCount > 0
                ? t('copy.replaceBody', { count: currentRowCount, dateLabel })
                : t('copy.replaceBodyUnknown', { dateLabel })
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('copy.replaceCancel')}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: 'destructive' })}
            disabled={copy.isPending || refreshing}
            onClick={(e) => {
              // Stay open while the copy runs; close once it settles.
              e.preventDefault();
              if (!source || copy.isPending || refreshing) return;
              copy.mutate(
                { showDateId, sourceSheetId: source.sheetId, replace: true },
                {
                  onSuccess: () => {
                    toast.success(t('copy.replaced'));
                    onClose();
                  },
                  onError: onClose,
                },
              );
            }}
          >
            {t('copy.replaceAction')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
