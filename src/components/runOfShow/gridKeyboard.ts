export type CellPos = { row: number; col: number };
export type CellKey = "ArrowUp" | "ArrowDown" | "Tab" | "ShiftTab";

/**
 * Where keyboard focus goes next. Arrows move within a column, Tab and Shift+Tab move
 * across columns and wrap to the next or previous row. Every move clamps at the ends.
 */
export function nextCell(
  pos: CellPos,
  key: CellKey,
  size: { rows: number; cols: number },
): CellPos {
  const lastRow = Math.max(0, size.rows - 1);
  const lastCol = Math.max(0, size.cols - 1);
  switch (key) {
    case "ArrowUp":
      return { row: Math.max(0, pos.row - 1), col: pos.col };
    case "ArrowDown":
      return { row: Math.min(lastRow, pos.row + 1), col: pos.col };
    case "Tab": {
      if (pos.col < lastCol) return { row: pos.row, col: pos.col + 1 };
      if (pos.row < lastRow) return { row: pos.row + 1, col: 0 };
      return { row: lastRow, col: lastCol };
    }
    case "ShiftTab": {
      if (pos.col > 0) return { row: pos.row, col: pos.col - 1 };
      if (pos.row > 0) return { row: pos.row - 1, col: lastCol };
      return { row: 0, col: 0 };
    }
  }
}

/** Kinds whose cells take keyboard focus. Time is computed, Artists has its own picker. */
const NAV_KINDS: ReadonlySet<string> = new Set(["duration", "title", "cell"]);

/**
 * Keys of the visible columns keyboard focus can land on, in display order. A cell's
 * column position is its index here, so hidden columns are skipped and a department
 * column placed first is reached first.
 */
export function navKeys(columns: { key: string; kind: string }[]): string[] {
  return columns.filter((c) => NAV_KINDS.has(c.kind)).map((c) => c.key);
}

/**
 * Column position of a band's (section or note) title: under Title, or the first position
 * when Title is hidden, since bands always show their title.
 */
export function bandCol(nav: string[]): number {
  return Math.max(0, nav.indexOf("title"));
}
