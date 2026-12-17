/**
 * Which columns stay put while a wide run of show scrolls sideways (the editor grid, the read
 * view and the share page): Time and Title, so you always know which row you are in. If Time is
 * hidden, Title alone. Columns between them (Length by default) slide under the pinned ones as
 * the grid scrolls. A sheet where nothing would be left to scroll pins none.
 *
 * Returns each pinned column's left offset in pixels, in display order, starting after `lead`
 * (the editor's row handle gutter; 0 for the read table): the widths of the pinned columns
 * before it.
 */
export function pinnedLefts(
  columns: ReadonlyArray<{ key: string; kind: string; width: number }>,
  lead: number,
): Map<string, number> {
  const pinned = new Map<string, number>();
  let left = lead;
  for (const c of columns) {
    if (c.kind !== "time" && c.kind !== "title") continue;
    pinned.set(c.key, left);
    left += c.width;
  }
  if (pinned.size === columns.length) return new Map();
  return pinned;
}
