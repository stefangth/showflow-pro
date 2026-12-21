import { useState } from 'react';
import { BookmarkPlus, CopyPlus, MoreHorizontal, Trash2 } from 'lucide-react';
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { RunOfShowCopySource } from '@/data/runOfShow';
import { useClearRunOfShow } from '@/hooks/useRunOfShow';
import { formatDateWithWeekday } from '@/lib/dates';
import { SaveTemplateDialog } from './SaveTemplateDialog';
import { CopySourceList } from './CopySourcePicker';

export type RunOfShowMoreMenuProps = {
  sheetId: string;
  dateIso: string;
  /** Rows on the sheet right now. The menu is only rendered for a sheet with rows. */
  rowCount: number;
  /** True while the sheet is refetching: the count may be stale, so Clear waits. */
  refreshing?: boolean;
  /** The active org, for its templates (Save as template). */
  orgId: string | null;
  /** The date's show, for "offer it first" in Save as template. Null when unknown. */
  showId: string | null;
  showTitle: string;
  /** The sheet's total length and department column count, for the Save as template summary. */
  totalSeconds: number;
  columnCount: number;
  /** True while the sheet is live or paused: Clear is greyed out (the server refuses it too). */
  live?: boolean;
  /** Dates to replace the rows from. Without any, Replace from another date is not offered. */
  replaceSources?: RunOfShowCopySource[];
  onReplaceFrom?: (source: RunOfShowCopySource) => void;
};

/**
 * Editor-only "More" menu at the end of the header actions. Holds Replace from another date,
 * Save as template, and
 * Clear all rows, which empties the sheet behind a confirm that names the row count.
 * Columns, share links and settings stay (clear_run_of_show deletes rows only).
 */
export function RunOfShowMoreMenu({
  sheetId,
  dateIso,
  rowCount,
  refreshing = false,
  orgId,
  showId,
  showTitle,
  totalSeconds,
  columnCount,
  live = false,
  replaceSources = [],
  onReplaceFrom,
}: RunOfShowMoreMenuProps) {
  const { t } = useTranslation('runOfShow');
  const clear = useClearRunOfShow();
  const [confirming, setConfirming] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const canReplace = !live && !!onReplaceFrom && replaceSources.length > 0;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon" className="h-9 w-9 rounded-control" aria-label={t('more.label')}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          {canReplace && (
            <DropdownMenuItem onSelect={() => setReplacing(true)}>
              <CopyPlus className="h-4 w-4" />
              {t('copy.replaceFrom')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setSavingTemplate(true)}>
            <BookmarkPlus className="h-4 w-4" />
            {t('templates.saveAction')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" disabled={live} onSelect={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" />
            {t('clear.action')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <p className="px-2 pb-1 pt-1.5 text-xs text-muted-foreground">
            {live ? t('clear.liveNote') : t('clear.menuNote')}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming && !live} onOpenChange={(open) => !open && !clear.isPending && setConfirming(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('clear.title', { count: rowCount })}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>{t('clear.body', { dateLabel: formatDateWithWeekday(dateIso) })}</p>
                <p>{t('clear.undoable')}</p>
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
      <Dialog open={replacing && canReplace} onOpenChange={setReplacing}>
        <DialogContent className="gap-0 p-0 sm:max-w-md">
          <DialogHeader className="px-4 pb-3 pt-4">
            <DialogTitle>{t('copy.replaceFrom')}</DialogTitle>
          </DialogHeader>
          <CopySourceList
            sources={replaceSources}
            onPick={(source) => {
              setReplacing(false);
              onReplaceFrom?.(source);
            }}
          />
        </DialogContent>
      </Dialog>
      <SaveTemplateDialog
        sheetId={sheetId}
        orgId={orgId}
        showId={showId}
        showTitle={showTitle}
        rowCount={rowCount}
        totalSeconds={totalSeconds}
        columnCount={columnCount}
        open={savingTemplate}
        onClose={() => setSavingTemplate(false)}
      />
    </>
  );
}
