import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

/** "End the show?" (Decision 7). Only its confirm button ends the run. */
export function EndShowDialog({
  open,
  onOpenChange,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onConfirm: () => void;
}) {
  const { t } = useTranslation('runOfShow');
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('live.endConfirm.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('live.endConfirm.body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('live.cancel')}</AlertDialogCancel>
          {/* A plain Button: AlertDialogAction closes on click, but the caller closes after the call resolves. */}
          <Button variant="destructive" onClick={onConfirm} disabled={pending}>
            {t('live.end')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
