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
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useCopyRunOfShow } from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';

type Props = {
  showDateId: string;
  /** The date to copy from. The dialog is open exactly while this is set. */
  source: RunOfShowCopySource | null;
  /** Rows on this date right now: what the replace removes. */
  currentRowCount: number;
  onClose: () => void;
};

/** Confirm before a copy replaces every row of this date. Nothing is written until Replace. */
export function ReplaceFromDateDialog({ showDateId, source, currentRowCount, onClose }: Props) {
  const { t } = useTranslation('runOfShow');
  const copy = useCopyRunOfShow();

  return (
    <AlertDialog open={!!source} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('copy.replaceTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {source
              ? t('copy.replaceBody', { count: currentRowCount, dateLabel: formatDateWithWeekday(source.date) })
              : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('copy.replaceCancel')}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: 'destructive' })}
            disabled={copy.isPending}
            onClick={() => {
              if (!source || copy.isPending) return;
              copy.mutate({ showDateId, sourceSheetId: source.sheetId, replace: true });
              onClose();
            }}
          >
            {t('copy.replaceAction')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
