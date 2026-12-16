import { Trash2 } from "lucide-react";
import { IconTooltip } from "@/components/common/IconTooltip";
import { Button } from "@/components/ui/button";

/** A library row's actions: a text action (Edit or Rename) and an icon-only Delete. */
export function RowActions({
  actionText,
  actionLabel,
  deleteText,
  deleteLabel,
  disabled,
  onAction,
  onDelete,
}: {
  actionText: string;
  actionLabel: string;
  deleteText: string;
  deleteLabel: string;
  disabled: boolean;
  onAction: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        aria-label={actionLabel}
        disabled={disabled}
        onClick={onAction}
        className="text-control font-medium text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        {actionText}
      </button>
      <IconTooltip label={deleteText}>
        <Button
          variant="ghost"
          size="icon"
          aria-label={deleteLabel}
          disabled={disabled}
          onClick={onDelete}
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </IconTooltip>
    </div>
  );
}
