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

/** The row handle gutter in pixels (w-14), where pinned columns start in the editor. */
export const HANDLE_PX = 56;

/**
 * A pinned cell (src/lib/runOfShow/pinnedColumns.ts): sticky from md up, on an opaque surface
 * that carries its row's wash. Phones keep the plain scroll, since the pinned columns alone
 * would fill the screen.
 */
export const PIN_CELL = "md:sticky md:z-10 md:pin-surface";

/** The last pinned cell: a divider once the grid is scrolled (read from PinnedScroll's group). */
export const PIN_EDGE =
  "md:border-r md:border-r-transparent md:group-data-[scrolled=true]/pin:border-r-border";
