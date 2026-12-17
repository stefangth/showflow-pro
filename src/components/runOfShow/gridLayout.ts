/**
 * Fixed widths of the grid's own chrome: the row gutter with its pick checkbox and drag
 * handle (always far left) and the row
 * menu (always far right). Every sheet column, built-in or department, carries its own
 * width from resolveColumns and is rendered with an inline style.
 */
export const GRID_WIDTH = {
  handle: "w-14",
  menu: "w-10",
} as const;
