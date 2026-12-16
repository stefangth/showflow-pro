/**
 * Fixed widths of the grid's own chrome: the row drag handle (always far left) and the row
 * menu (always far right). Every sheet column, built-in or department, carries its own
 * width from resolveColumns and is rendered with an inline style.
 */
export const GRID_WIDTH = {
  handle: "w-8",
  menu: "w-10",
} as const;
