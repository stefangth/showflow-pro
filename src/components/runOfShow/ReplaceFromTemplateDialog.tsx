import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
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
import type { RunOfShowTemplate } from '@/data/runOfShow';
import { useCopyRunOfShowFromTemplate } from '@/hooks/useRunOfShow';

type Props = {
  showDateId: string;
  /** The template to apply. The dialog is open exactly while this is set. */
  template: RunOfShowTemplate | null;
  /** True while the sheet is refetching: Replace waits for it. */
  refreshing?: boolean;
  onClose: () => void;
};

/**
 * Confirm before a template replaces the rows of this date (the not-empty race from Start
 * from). The current rows go to History as a before_template checkpoint, so it can be undone.
 */
export function ReplaceFromTemplateDialog({ showDateId, template, refreshing = false, onClose }: Props) {
  const { t } = useTranslation('runOfShow');
  const copy = useCopyRunOfShowFromTemplate();
  // Keep the last template so the title does not blank while the dialog animates out.
  const [last, setLast] = useState<RunOfShowTemplate | null>(template);
  if (template && template !== last) setLast(template);
  const shown = template ?? last;

  return (
    <AlertDialog open={!!template} onOpenChange={(open) => !open && !copy.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{shown ? t('templates.replaceTitle', { name: shown.name }) : null}</AlertDialogTitle>
          <AlertDialogDescription>{t('templates.replaceBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={copy.isPending}>{t('templates.replaceCancel')}</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: 'destructive' })}
            disabled={copy.isPending || refreshing}
            onClick={(e) => {
              // Stay open while the copy runs; close once it settles.
              e.preventDefault();
              if (!template || copy.isPending || refreshing) return;
              copy.mutate(
                { showDateId, templateId: template.id, replace: true },
                {
                  onSuccess: () => {
                    toast.success(t('templates.started', { name: template.name }));
                    onClose();
                  },
                  onError: onClose,
                },
              );
            }}
          >
            {t('templates.replaceAction')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
