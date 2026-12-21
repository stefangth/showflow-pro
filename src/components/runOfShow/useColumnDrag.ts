import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { dropSlotRange } from "@/lib/runOfShow/columnFocus";

type Col = { key: string; kind: string; label: string };

type Drag = {
  key: string;
  /** Where it lands, counted among the other columns (dropSlotRange). */
  slot: number;
  /** The slot it started in: dropping there changes nothing. */
  from: number;
  pointer: boolean;
  /** Pointer drags: how far the header has been moved sideways, in pixels. */
  dx: number;
};

/** How a column paints while one is being moved. */
export type ColumnDragMark = "lifted" | "dropBefore" | "dropAfter";

/**
 * Moving a column by its header grabber, with the pointer or the keyboard (Space or Enter
 * picks up, the left and right arrow keys move, Space or Enter drops, Escape cancels). Only
 * the display moves while dragging; `onDrop` gets the column and the key it lands before
 * (null for the end) and persists it. Each step is announced through `announcement`.
 */
export function useColumnDrag({
  cols,
  headerRef,
  onDrop,
}: {
  /** Visible columns in display order. */
  cols: readonly Col[];
  /** The header row: its `[data-col-header]` cells give the drop positions for a pointer. */
  headerRef: RefObject<HTMLElement>;
  onDrop: (key: string, beforeKey: string | null) => void;
}) {
  const { t } = useTranslation("runOfShow");
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const startX = useRef(0);

  const labelOf = (key: string) => cols.find((c) => c.key === key)?.label ?? key;
  const rest = (key: string) => cols.filter((c) => c.key !== key);
  const place = (key: string, slot: number) => ({
    column: labelOf(key),
    position: slot + 1,
    total: cols.length,
  });

  const start = (key: string, pointer: boolean) => {
    const from = cols.findIndex((c) => c.key === key);
    if (from < 0) return;
    setDrag({ key, slot: from, from, pointer, dx: 0 });
    if (!pointer) setAnnouncement(t("columns.drag.pickedUp", { column: labelOf(key) }));
  };

  const moveTo = (slot: number) => {
    if (!drag) return;
    const { min, max } = dropSlotRange(cols, drag.key);
    const next = Math.min(max, Math.max(min, slot));
    if (next === drag.slot) return;
    setDrag({ ...drag, slot: next });
    if (!drag.pointer) setAnnouncement(t("columns.drag.moved", place(drag.key, next)));
  };

  const drop = () => {
    if (!drag) return;
    const others = rest(drag.key);
    setDrag(null);
    setAnnouncement(t("columns.drag.dropped", place(drag.key, drag.slot)));
    if (drag.slot !== drag.from) onDrop(drag.key, others[drag.slot]?.key ?? null);
  };

  const cancel = () => {
    if (!drag) return;
    setDrag(null);
    setAnnouncement(t("columns.drag.cancelled", { column: labelOf(drag.key) }));
  };

  /** The slot under a pointer at clientX: past how many of the other columns' middles it is. */
  const slotAt = (key: string, clientX: number) => {
    const cells = Array.from(headerRef.current?.querySelectorAll<HTMLElement>("[data-col-header]") ?? []);
    let slot = 0;
    for (const cell of cells) {
      if (cell.dataset.colHeader === key) continue;
      const box = cell.getBoundingClientRect();
      if (clientX > box.left + box.width / 2) slot += 1;
    }
    return slot;
  };

  const grabberProps = (key: string) => ({
    "aria-label": t("columns.drag.grab", { column: labelOf(key) }),
    "aria-pressed": drag?.key === key,
    onKeyDown: (e: React.KeyboardEvent) => {
      const active = drag?.key === key && !drag.pointer;
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (active) drop();
        else if (!drag) start(key, false);
      } else if (active && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        e.stopPropagation();
        moveTo(drag.slot + (e.key === "ArrowLeft" ? -1 : 1));
      } else if (drag?.key === key && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    },
    onBlur: () => {
      if (drag?.key === key && !drag.pointer) cancel();
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || drag) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      startX.current = e.clientX;
      start(key, true);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (drag?.key !== key || !drag.pointer) return;
      const { min, max } = dropSlotRange(cols, key);
      const slot = Math.min(max, Math.max(min, slotAt(key, e.clientX)));
      const dx = e.clientX - startX.current;
      if (slot !== drag.slot || dx !== drag.dx) setDrag({ ...drag, slot, dx });
    },
    onPointerUp: () => {
      if (drag?.key === key && drag.pointer) drop();
    },
    onPointerCancel: () => {
      if (drag?.key === key && drag.pointer) cancel();
    },
  });

  // Marks: the lifted column, and the 3px line where it lands (none where it started).
  const marks = new Map<string, ColumnDragMark>();
  if (drag) {
    marks.set(drag.key, "lifted");
    if (drag.slot !== drag.from) {
      const others = rest(drag.key);
      const before = others[drag.slot];
      if (before) marks.set(before.key, "dropBefore");
      else if (others.length > 0) marks.set(others[others.length - 1].key, "dropAfter");
    }
  }

  return {
    dragging: drag?.key ?? null,
    liftOffset: drag?.pointer ? drag.dx : 0,
    marks,
    announcement,
    grabberProps,
  };
}
