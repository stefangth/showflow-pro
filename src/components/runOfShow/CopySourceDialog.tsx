import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Metric } from "@/components/ui/metric";
import { formatDateWithWeekday } from "@/lib/dates";
import type { RunOfShowCopySource } from "@/lib/runOfShow/copySource";
import { CopySourceRowCount } from "./StartFromPanel";

type CopySourceDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Already sorted, newest first (`sortCopySources`). */
  sources: RunOfShowCopySource[];
  onSelect: (sourceSheetId: string) => void;
};

/** Pick the date whose run of show is copied: date, venue and row count per source. */
export function CopySourceDialog({ open, onOpenChange, sources, onSelect }: CopySourceDialogProps) {
  const { t } = useTranslation("runOfShow");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("copy.dialogTitle")}</DialogTitle>
          <DialogDescription>{t("copy.dialogBody")}</DialogDescription>
        </DialogHeader>
        <ul className="m-0 max-h-96 list-none space-y-1 overflow-y-auto p-0">
          {sources.map((s) => (
            <li key={s.sheetId}>
              <button
                type="button"
                data-sheet-id={s.sheetId}
                onClick={() => onSelect(s.sheetId)}
                className="flex w-full items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-control hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0">
                  <Metric size="body" className="block font-medium">
                    {formatDateWithWeekday(s.date)}
                  </Metric>
                  <span className="block truncate text-muted-foreground">{s.venue ?? t("copy.noVenue")}</span>
                </span>
                <span className="shrink-0 text-muted-foreground">
                  <CopySourceRowCount count={s.rowCount} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
