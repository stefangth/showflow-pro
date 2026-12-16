import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Metric } from "@/components/ui/metric";
import { useSaveRunOfShowSegment } from "@/hooks/useRunOfShow";
import { formatDuration } from "@/lib/runOfShow/timing";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";
import { cn } from "@/lib/utils";
import { SEGMENT_NAME_MAX } from "./segments";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sheetId: string;
  /** Picked rows in sheet order, with their 1-based row number. */
  rows: { row: RunOfShowViewRow; n: number }[];
  /** After a successful save (the caller clears the selection). */
  onSaved: () => void;
};

/**
 * Names the picked rows and saves them as a segment. On an error the dialog stays open; the
 * mutation hook toasts the reason (name taken, too many rows, org limit).
 */
export function SaveSegmentDialog({
  open,
  onOpenChange,
  sheetId,
  rows,
  onSaved,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const save = useSaveRunOfShowSegment();
  const [name, setName] = useState("");
  const trimmed = name.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= SEGMENT_NAME_MAX;

  const change = (next: boolean) => {
    if (!next) setName("");
    onOpenChange(next);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || save.isPending) return;
    save.mutate(
      { sheetId, rowIds: rows.map((r) => r.row.id), name: trimmed },
      {
        onSuccess: () => {
          toast.success(t("library.saved"));
          setName("");
          onSaved();
          onOpenChange(false);
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{t("library.saveAsSegment")}</DialogTitle>
            <DialogDescription className="text-control">
              {t("library.saveNote")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="save-segment-name">{t("library.nameLabel")}</Label>
            <Input
              id="save-segment-name"
              value={name}
              maxLength={SEGMENT_NAME_MAX}
              autoFocus
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <ul
            aria-label={t("library.previewLabel")}
            className="m-0 max-h-64 list-none overflow-y-auto rounded-control border border-border p-0"
          >
            {rows.map(({ row, n }) => (
              <li
                key={row.id}
                className="flex items-baseline gap-3 border-b border-border px-3 py-1.5 text-control last:border-b-0"
              >
                <span className="w-14 shrink-0 text-right text-muted-foreground">
                  {row.kind === "item" && (
                    <Metric
                      size="body"
                      className={cn(!row.timed && "line-through")}
                    >
                      {formatDuration(row.durationSeconds ?? 0)}
                    </Metric>
                  )}
                </span>
                <span
                  className={cn(
                    "min-w-0 truncate",
                    row.kind === "section" && "font-semibold",
                    (row.kind === "note" || row.title === "") &&
                      "text-muted-foreground",
                  )}
                >
                  {row.title || t("library.untitledRow", { n })}
                </span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => change(false)}
            >
              {t("library.cancel")}
            </Button>
            <Button type="submit" disabled={!valid || save.isPending}>
              {t("library.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
