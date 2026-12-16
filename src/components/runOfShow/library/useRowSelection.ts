import { useCallback, useState } from "react";

/**
 * Rows picked in the editor grid for "Save as segment". Page-local: nothing is stored.
 * The pure helpers below carry the logic; the hook only holds state.
 */
export type RowSelection = {
  /** Picked row ids. Order does not matter: pickedInOrder sorts by the sheet. */
  picked: ReadonlySet<string>;
  /** The last clicked row, the start of a Shift+click range. */
  anchor: string | null;
};

export const EMPTY_SELECTION: RowSelection = { picked: new Set(), anchor: null };

/** Picks or unpicks one row and makes it the range anchor. */
export function toggleRow(sel: RowSelection, id: string): RowSelection {
  const picked = new Set(sel.picked);
  if (picked.has(id)) picked.delete(id);
  else picked.add(id);
  return { picked, anchor: id };
}

/**
 * Shift+click: picks every row between the anchor and `id` (both included) in sheet order.
 * Without an anchor still on the sheet it is a plain toggle.
 */
export function pickRange(
  sel: RowSelection,
  order: readonly string[],
  id: string,
): RowSelection {
  const from = sel.anchor === null ? -1 : order.indexOf(sel.anchor);
  const to = order.indexOf(id);
  if (from < 0 || to < 0) return toggleRow(sel, id);
  const [lo, hi] = from <= to ? [from, to] : [to, from];
  const picked = new Set(sel.picked);
  for (let i = lo; i <= hi; i++) picked.add(order[i]);
  return { picked, anchor: id };
}

/**
 * Drops ids that are no longer on the sheet (deleted here or by another editor). Returns the
 * same object when nothing changed, so a render-time prune never loops.
 */
export function pruneSelection(
  sel: RowSelection,
  existing: readonly string[],
): RowSelection {
  const keep = new Set(existing);
  const gone = [...sel.picked].some((id) => !keep.has(id));
  const anchorGone = sel.anchor !== null && !keep.has(sel.anchor);
  if (!gone && !anchorGone) return sel;
  return {
    picked: new Set([...sel.picked].filter((id) => keep.has(id))),
    anchor: anchorGone ? null : sel.anchor,
  };
}

/** The picked ids in sheet order. */
export function pickedInOrder(
  sel: RowSelection,
  order: readonly string[],
): string[] {
  return order.filter((id) => sel.picked.has(id));
}

/** Selection state for the grid. `order` is the sheet's row ids, top to bottom. */
export function useRowSelection(order: readonly string[]) {
  const [raw, setSel] = useState<RowSelection>(EMPTY_SELECTION);
  // A refetch can drop rows: prune during render so a gone row never counts.
  const sel = pruneSelection(raw, order);
  if (sel !== raw) setSel(sel);

  const click = useCallback(
    (id: string, shift: boolean) =>
      setSel((s) => {
        const current = pruneSelection(s, order);
        return shift ? pickRange(current, order, id) : toggleRow(current, id);
      }),
    [order],
  );
  const clear = useCallback(() => setSel(EMPTY_SELECTION), []);

  return {
    picked: sel.picked,
    count: sel.picked.size,
    isPicked: (id: string) => sel.picked.has(id),
    ordered: pickedInOrder(sel, order),
    click,
    clear,
  };
}
