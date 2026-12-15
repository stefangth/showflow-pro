import { useRef } from "react";
import { clampColumnWidth } from "@/lib/runOfShow/viewModel";

const KEY_STEP = 16;
// Mirrors the clamp in clampColumnWidth, exposed for assistive tech.
const MIN = clampColumnWidth(0);
const MAX = clampColumnWidth(Number.MAX_SAFE_INTEGER);

type Props = {
  label: string;
  width: number;
  /** Called on every pointer move with the clamped live width. */
  onPreview?: (width: number) => void;
  /** Called once when the drag ends (or per key press) with the clamped width. */
  onCommit: (width: number) => void;
};

/** Drag handle on a column header's right edge. Pointer capture keeps the drag alive outside the handle. */
export function ColumnResizeHandle({ label, width, onPreview, onCommit }: Props) {
  const drag = useRef<{ startX: number; startWidth: number; last: number } | null>(null);

  // Abandon the drag: show the saved width again.
  const abandon = () => {
    const d = drag.current;
    drag.current = null;
    if (d) onPreview?.(d.startWidth);
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      className="absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none hover:bg-hover-tint focus-visible:bg-hover-tint"
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { startX: e.clientX, startWidth: width, last: width };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.last = clampColumnWidth(d.startWidth + e.clientX - d.startX);
        onPreview?.(d.last);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        e.currentTarget.releasePointerCapture?.(e.pointerId);
        if (d && d.last !== d.startWidth) onCommit(d.last);
      }}
      onPointerCancel={abandon}
      // Capture lost without a pointerup (already committed drags have no drag state left).
      onLostPointerCapture={abandon}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const next = clampColumnWidth(width + (e.key === "ArrowRight" ? KEY_STEP : -KEY_STEP));
        if (next !== width) onCommit(next);
      }}
    />
  );
}
