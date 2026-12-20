import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { RUN_OF_SHOW_LIMITS } from "@/lib/runOfShow/limits";
import { EditableCell } from "./EditableCell";

type Props = {
  value: string;
  ariaLabel: string;
  onCommit: (next: string) => void | Promise<unknown>;
  pos: { row: number; col: number };
};

/**
 * The "Show while calling" cell while the sheet is live: it stops at three lines so the sheet
 * stays scannable, and Read all opens this one cell. Editing works as in any other cell.
 */
export function ClampedNotes({ value, ariaLabel, onCommit, pos }: Props) {
  const { t } = useTranslation("runOfShow");
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Measured when the text changes and whenever the cell resizes (a column width change).
  useLayoutEffect(() => {
    const shown = box.current?.querySelector<HTMLElement>("button[data-cell-row]");
    if (!shown || expanded) return;
    const measure = () => setClipped(shown.scrollHeight > shown.clientHeight + 1);
    const frame = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(shown);
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
    };
  }, [value, expanded]);

  return (
    <div ref={box}>
      <EditableCell
        value={value}
        maxLength={RUN_OF_SHOW_LIMITS.cellChars}
        multiline
        ariaLabel={ariaLabel}
        onCommit={onCommit}
        pos={pos}
        // No vertical padding while clamped: padding would show the top of a fourth line.
        displayClassName={expanded ? undefined : "my-1.5 py-0 line-clamp-3"}
      />
      {(clipped || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
          className="mx-2 mb-2 rounded-field text-caption font-medium text-accent-700 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {expanded ? t("live.showLess") : t("live.showAll")}
        </button>
      )}
    </div>
  );
}
