import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Columns3 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { RunOfShowColumn } from "@/data/runOfShow";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";

type LabelDialogProps = {
  open: boolean;
  title: string;
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSave: (label: string) => void;
};

/** Small dialog asking for a column label: max 100 characters, not empty after trim. */
function LabelDialog({ open, title, initial, onOpenChange, onSave }: LabelDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {/* Mounted only while open, so every open starts from `initial`. */}
        {open && <LabelForm initial={initial} onOpenChange={onOpenChange} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

type LabelFormProps = Pick<LabelDialogProps, "initial" | "onOpenChange" | "onSave">;

function LabelForm({ initial, onOpenChange, onSave }: LabelFormProps) {
  const { t } = useTranslation("runOfShow");
  const [value, setValue] = useState(initial);
  const trimmed = value.trim();
  const submit = () => {
    if (!trimmed) return;
    onSave(trimmed);
    onOpenChange(false);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input
        autoFocus
        aria-label={t("columns.nameLabel")}
        value={value}
        maxLength={RUN_OF_SHOW_LIMITS.columnLabelChars}
        onChange={(e) => setValue(e.target.value)}
      />
      <DialogFooter className="mt-4">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          {t("columns.cancel")}
        </Button>
        <Button type="submit" disabled={!trimmed}>
          {t("columns.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

type ColumnMenuProps = {
  /** The column label, shown as typed. */
  label: string;
  isFirst: boolean;
  isLast: boolean;
  onRename: (label: string) => void;
  onHide: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
};

/** Menu in a department column header: rename, hide, move, remove. */
export function ColumnMenu({
  label,
  isFirst,
  isLast,
  onRename,
  onHide,
  onMove,
  onRemove,
}: ColumnMenuProps) {
  const { t } = useTranslation("runOfShow");
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("columns.menu", { column: label })}
          >
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => setRenaming(true)}>
            {t("columns.rename")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onHide}>{t("columns.hide")}</DropdownMenuItem>
          <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
            {t("columns.moveLeft")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
            {t("columns.moveRight")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" onSelect={() => setRemoving(true)}>
            {t("columns.remove")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <LabelDialog
        open={renaming}
        title={t("columns.renameTitle")}
        initial={label}
        onOpenChange={setRenaming}
        onSave={onRename}
      />
      <AlertDialog open={removing} onOpenChange={setRemoving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("columns.removeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("columns.removeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("columns.cancel")}</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={onRemove}>
              {t("columns.removeConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

type ColumnsMenuProps = {
  hidden: RunOfShowColumn[];
  atLimit: boolean;
  onAdd: (label: string) => void;
  onShow: (key: string) => void;
};

/** Header level control: add a column and bring hidden columns back. */
export function ColumnsMenu({ hidden, atLimit, onAdd, onShow }: ColumnsMenuProps) {
  const { t } = useTranslation("runOfShow");
  const [adding, setAdding] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <Columns3 className="mr-1 h-4 w-4" />
            {t("columns.manage")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={atLimit} onSelect={() => setAdding(true)}>
            {t("columns.add")}
          </DropdownMenuItem>
          {atLimit && (
            <p className="m-0 px-2 py-1.5 text-control text-muted-foreground">
              {t("columns.limit", { max: RUN_OF_SHOW_LIMITS.columns })}
            </p>
          )}
          {hidden.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>{t("columns.hidden")}</DropdownMenuLabel>
              {hidden.map((c) => (
                <DropdownMenuItem key={c.key} onSelect={() => onShow(c.key)}>
                  {c.label}
                </DropdownMenuItem>
              ))}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <LabelDialog
        open={adding}
        title={t("columns.addTitle")}
        initial=""
        onOpenChange={setAdding}
        onSave={onAdd}
      />
    </>
  );
}
