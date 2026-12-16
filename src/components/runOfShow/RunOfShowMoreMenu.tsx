import { useState } from 'react';
import { MoreHorizontal, Trash2 } from 'lucide-react';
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
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useClearRunOfShow } from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';

export type RunOfShowMoreMenuProps = {
  sheetId: string;
  dateIso: string;
  /** Rows on the sheet right now. The menu is only rendered for a sheet with rows. */
  rowCount: number;
  /** True while the sheet is refetching: the count may be stale, so Clear waits. */
  refreshing?: boolean;
};

/**
 * Editor-only "More" menu at the end of the header actions. Holds Clear all rows, which
 * empties the sheet behind a confirm that names the row count. Columns, share links and
 * settings stay (clear_run_of_show deletes rows only).
 */
export function RunOfShowMoreMenu({ sheetId, dateIso, rowCount, refreshing = false }: RunOfShowMoreMenuProps) {
  const { t } = useTranslation('runOfShow');
  const clear = useClearRunOfShow();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon" className="h-8 w-8" aria-label={t('more.label')}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuItem className="text-destructive" onSelect={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" />
            {t('clear.action')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">{t('clear.menuNote')}</p>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={(open) => !open && !clear.isPending && setConfirming(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('clear.title', { count: rowCount })}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>{t('clear.body', { dateLabel: formatDateWithWeekday(dateIso) })}</p>
                <p>{t('clear.irreversible')}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={clear.isPending}>{t('clear.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: 'destructive' })}
              disabled={clear.isPending || refreshing}
              onClick={(e) => {
                // Stay open while the clear runs; close once it settles.
                e.preventDefault();
                if (clear.isPending || refreshing) return;
                clear.mutate(
                  { sheetId },
                  {
                    onSuccess: (cleared) => {
                      toast.success(t('clear.done', { count: cleared }));
                      setConfirming(false);
                    },
                    onError: () => setConfirming(false),
                  },
                );
              }}
            >
              {t('clear.confirm', { count: rowCount })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
