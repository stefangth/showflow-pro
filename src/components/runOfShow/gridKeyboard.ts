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
