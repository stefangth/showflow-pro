import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoreHorizontal } from "lucide-react";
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
  isFirst: boolean;
  isLast: boolean;
  atLimit: boolean;
  /** A title or any cell text: deleting asks for confirmation. */
  hasContent: boolean;
  onInsert: (kind: RunOfShowRowKind) => void;
  onChangeKind: (kind: RunOfShowRowKind) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
};

export function RowMenu({
  rowNumber,
  kind,
  isFirst,
  isLast,
  atLimit,
  hasContent,
  onInsert,
  onChangeKind,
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
