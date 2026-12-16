import { Trans, useTranslation } from 'react-i18next';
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
import { Metric } from '@/components/ui/metric';
import type { RunOfShowVersion } from '@/data/runOfShow';
import { useRestoreRunOfShowVersion } from '@/hooks/useRunOfShow';
import { formatTimeShort } from '@/lib/dates';
import { runOfShowErrorKey } from '@/lib/runOfShow/errors';
import { versionTime } from '@/lib/runOfShow/history';

export type RestoreVersionDialogProps = {
  /** The entry to restore; the dialog is open while it is set. */
  version: Pick<RunOfShowVersion, 'id' | 'kind' | 'createdAt' | 'lastEditAt'> | null;
  onClose: () => void;
  /** After a restore, or when the entry turns out to be current or gone: leave the preview. */
  onDone: () => void;
};

/**
 * Confirms a restore. The mutation toasts its own errors; a version that matches the sheet
 * as it is now, or no longer exists, also ends the preview.
 */
export function RestoreVersionDialog({ version, onClose, onDone }: RestoreVersionDialogProps) {
  const { t } = useTranslation('runOfShow');
  const restore = useRestoreRunOfShowVersion();
  const time = version ? formatTimeShort(versionTime(version)) : '';

  return (
    <AlertDialog open={!!version} onOpenChange={(open) => !open && !restore.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <Trans
              t={t}
              i18nKey="history.restoreDialog.title"
              values={{ time }}
              components={{ m: <Metric className="text-lg">{null}</Metric> }}
            />
          </AlertDialogTitle>
          <AlertDialogDescription>{t('history.restoreDialog.body')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={restore.isPending}>{t('history.restoreDialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={restore.isPending}
            onClick={(e) => {
              // Stay open while the restore runs; close once it settles.
              e.preventDefault();
              if (!version || restore.isPending) return;
              restore.mutate(
                { versionId: version.id },
                {
                  onSuccess: () => {
                    toast.success(t('history.restoreDialog.done'));
                    onDone();
                  },
                  onError: (err) => {
                    const key = runOfShowErrorKey(err);
                    if (key === 'errors.versionIsCurrent' || key === 'errors.versionGone') onDone();
                    else onClose();
                  },
                },
              );
            }}
          >
            {t('history.restoreDialog.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
