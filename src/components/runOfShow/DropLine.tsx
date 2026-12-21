import { cn } from "@/lib/utils";
import type { ColumnDragMark } from "./useColumnDrag";

/** The 3px accent line where a dragged column lands. */
export function DropLine({ mark }: { mark: ColumnDragMark | undefined }) {
  if (mark !== "dropBefore" && mark !== "dropAfter") return null;
  return (
    <span
      aria-hidden="true"
      data-drop-line={mark}
      className={cn(
        "pointer-events-none absolute inset-y-0 z-20 w-[3px] bg-accent-500",
        mark === "dropBefore" ? "left-0" : "right-0",
      )}
    />
  );
}
