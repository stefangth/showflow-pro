import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Library, MoreHorizontal, Timer, TimerOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { RunOfShowRowKind } from "@/data/runOfShow";

const KINDS: RunOfShowRowKind[] = ["item", "section", "note"];

type Props = {
  /** 1-based, for labels. */
  rowNumber: number;
  kind: RunOfShowRowKind;
  /** False when the item is left out of timing. Ignored for sections and notes. */
  timed: boolean;
  isFirst: boolean;
  isLast: boolean;
  atLimit: boolean;
  /** A title or any cell text: deleting asks for confirmation. */
  hasContent: boolean;
  onInsert: (kind: RunOfShowRowKind) => void;
  /** Opens the segment library to insert a saved segment below this row. */
  onOpenLibrary: () => void;
  onChangeKind: (kind: RunOfShowRowKind) => void;
  /** Leave the item out of timing (false) or count it again (true). */
  onSetTimed: (timed: boolean) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
};

export function RowMenu({
  rowNumber,
  kind,
  timed,
  isFirst,
  isLast,
  atLimit,
  hasContent,
  onInsert,
  onOpenLibrary,
  onChangeKind,
  onSetTimed,
  onMove,
  onDelete,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("grid.rowMenu", { n: rowNumber })}
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={atLimit}
            onSelect={() => onInsert("item")}
          >
            {t("grid.addItemBelow")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={atLimit}
            onSelect={() => onInsert("section")}
          >
            {t("grid.addSectionBelow")}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={atLimit}
            onSelect={() => onInsert("note")}
          >
            {t("grid.addNoteBelow")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {/* Not disabled at the row limit: the panel says why nothing fits. */}
          <DropdownMenuItem onSelect={onOpenLibrary}>
            <Library className="h-4 w-4" />
            {t("library.open")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              {t("grid.changeKind")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {KINDS.filter((k) => k !== kind).map((k) => (
                <DropdownMenuItem key={k} onSelect={() => onChangeKind(k)}>
                  {t(`kinds.${k}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {/* Only items have a length, so only items can be left out of timing. */}
          {kind === "item" && (
            <DropdownMenuItem onSelect={() => onSetTimed(!timed)}>
              {timed ? (
                <TimerOff className="h-4 w-4" />
              ) : (
                <Timer className="h-4 w-4" />
              )}
              {timed ? t("grid.leaveOutOfTiming") : t("grid.countInTiming")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
            {t("grid.moveUp")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
            {t("grid.moveDown")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            onSelect={() => (hasContent ? setConfirming(true) : onDelete())}
          >
            {t("grid.deleteRow")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("grid.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("grid.deleteBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("grid.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete}>
              {t("grid.deleteConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
