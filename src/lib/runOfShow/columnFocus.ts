/**
 * Display helpers for the editor grid's Focus picker and column drag. Focus is a view only:
 * it changes the order on screen, never the stored column order.
 */

type Col = { key: string; kind: string };

/** Time, Length and Title stay where they are: they carry no grabber. */
const FIXED_KINDS: ReadonlySet<string> = new Set(["time", "duration", "title"]);

export function isMovableColumn(c: Col): boolean {
  return !FIXED_KINDS.has(c.kind);
}

/**
 * The columns with the focused one moved right after Title (first when Title is not shown).
 * Null, or a key that is not among the columns, leaves the order as it is.
 */
export function focusOrder<C extends Col>(cols: readonly C[], focusKey: string | null): C[] {
  const focused = focusKey === null ? undefined : cols.find((c) => c.key === focusKey);
  if (!focused) return [...cols];
  const rest = cols.filter((c) => c !== focused);
  const at = rest.findIndex((c) => c.kind === "title") + 1;
  return [...rest.slice(0, at), focused, ...rest.slice(at)];
}

/** True when the row has something in the focused column: text, or linked people for Artists. */
export function rowMatchesFocus(
  row: { cells: Record<string, string>; artists: readonly unknown[] },
  focusKey: string | null,
): boolean {
  if (focusKey === null) return true;
  if (focusKey === "artists") return row.artists.length > 0;
  return (row.cells[focusKey] ?? "").trim() !== "";
}

/**
 * How many single moves (move_run_of_show_column, one visible neighbour each) take `key` to
 * just before `beforeKey`, or to the end for null. Negative moves left. `order` is the
 * visible columns in stored order.
 */
export function dropSteps(order: readonly string[], key: string, beforeKey: string | null): number {
  const from = order.indexOf(key);
  if (from < 0) return 0;
  const rest = order.filter((k) => k !== key);
  const at = beforeKey === null ? rest.length : rest.indexOf(beforeKey);
  if (at < 0) return 0;
  return at - from;
}

/**
 * The slots a dragged column may land in, counted among the other columns (slot i is before
 * the i-th of them, the last slot is the end): never in front of the fixed columns that lead
 * the grid.
 */
export function dropSlotRange(cols: readonly Col[], key: string): { min: number; max: number } {
  const rest = cols.filter((c) => c.key !== key);
  let min = 0;
  while (min < rest.length && !isMovableColumn(rest[min])) min += 1;
  return { min, max: rest.length };
}
