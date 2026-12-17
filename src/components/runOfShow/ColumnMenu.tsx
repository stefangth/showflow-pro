import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Columns3, Lock } from "lucide-react";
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
import { StatusPill } from "@/components/ui/status-pill";
import type { DisplayColumn } from "@/lib/runOfShow/columns";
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

type ColumnMenuBase = {
  /** The column label, shown as typed. */
  label: string;
  isFirst: boolean;
  isLast: boolean;
  /** False on the last visible column that is not Artists (see canHide): Hide is disabled. */
  canHide?: boolean;
  onRename: (label: string) => void;
  onHide: () => void;
  onMove: (direction: -1 | 1) => void;
};

type ColumnMenuProps = ColumnMenuBase &
  (
    | {
        builtin?: undefined;
        onRemove: () => void;
        /** Is this the column picked for "Show while calling"? Department columns only. */
        isLiveNotes?: boolean;
        /** Toggle the pick. Given only for visible department columns; without it the item is absent. */
        onToggleLiveNotes?: () => void;
      }
    | {
        /** A built-in column (Time, Length, Title, Artists): reset instead of remove. */
        builtin: { defaultLabel: string; renamed: boolean; onReset: () => void };
        onRemove?: undefined;
        /** Accepted but ignored: a built-in is never offered "Show while calling". */
        isLiveNotes?: boolean;
        onToggleLiveNotes?: () => void;
      }
  );

/**
 * Menu in a column header: rename, hide, move. Department columns can also be removed;
 * built-ins cannot, and offer "Reset to default name" once renamed.
 */
export function ColumnMenu({
  label,
  isFirst,
  isLast,
  canHide = true,
  onRename,
  onHide,
  onMove,
  builtin,
  onRemove,
  isLiveNotes = false,
  onToggleLiveNotes,
}: ColumnMenuProps) {
  const { t } = useTranslation("runOfShow");
  const [renaming, setRenaming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const hideReasonId = useId();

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
          <DropdownMenuItem
            disabled={!canHide}
            aria-describedby={canHide ? undefined : hideReasonId}
            onSelect={onHide}
          >
            {t("columns.hide")}
          </DropdownMenuItem>
          {!canHide && (
            <p id={hideReasonId} className="m-0 px-2 pb-1.5 text-caption text-muted-foreground">
              {t("columns.lastVisible")}
            </p>
          )}
          {builtin?.renamed && (
            <DropdownMenuItem onSelect={builtin.onReset}>
              {t("columns.resetName")}
              <span className="ml-auto pl-4 text-caption text-muted-foreground">
                {builtin.defaultLabel}
              </span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={isFirst} onSelect={() => onMove(-1)}>
            {t("columns.moveLeft")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={isLast} onSelect={() => onMove(1)}>
            {t("columns.moveRight")}
          </DropdownMenuItem>
          {onToggleLiveNotes && !builtin && (
            <DropdownMenuItem onSelect={onToggleLiveNotes}>
              {isLiveNotes ? t("columns.liveNotesStop") : t("columns.liveNotes")}
              {isLiveNotes && <Check className="ml-auto h-4 w-4" aria-hidden="true" />}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {builtin ? (
            <p className="m-0 flex max-w-60 items-start gap-1.5 px-2 py-1.5 text-caption text-muted-foreground">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("columns.builtinLocked")}
            </p>
          ) : (
            <DropdownMenuItem className="text-destructive" onSelect={() => setRemoving(true)}>
              {t("columns.remove")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <LabelDialog
        open={renaming}
        title={t("columns.renameTitle")}
        initial={label}
        onOpenChange={setRenaming}
        onSave={onRename}
      />
      {onRemove && (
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
      )}
    </>
  );
}

type ColumnsMenuProps = {
  /** Hidden columns in display order, built-ins included (from allColumns). */
  hidden: DisplayColumn[];
  /** Department columns only: built-ins never count toward the limit. */
  atLimit: boolean;
  onAdd: (label: string) => void;
  onShow: (column: DisplayColumn) => void;
};

/** Header level control: add a column and bring hidden columns back. The trigger counts the hidden ones. */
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
            {hidden.length > 0 && (
              <span className="ml-1.5">
                <StatusPill tone="neutral">
                  {t("columns.hiddenCount", { count: hidden.length })}
                </StatusPill>
              </span>
            )}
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
                <DropdownMenuItem key={c.key} onSelect={() => onShow(c)}>
                  {t("columns.show", { column: c.label })}
                  {c.kind !== "cell" && (
                    <span className="ml-auto pl-4 text-caption text-muted-foreground">
                      {t("columns.builtinHint")}
                    </span>
                  )}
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
