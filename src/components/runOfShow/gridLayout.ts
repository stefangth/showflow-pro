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

/** The row menu column in pixels (w-10). */
export const MENU_PX = 40;

/**
 * A pinned cell (src/lib/runOfShow/pinnedColumns.ts): sticky from md up, on an opaque surface
 * that carries its row's wash, stretched to the row's height so taller cells never show through
 * under it. Phones keep the plain scroll, since the pinned columns alone
 * would fill the screen.
 */
export const PIN_CELL = "md:sticky md:z-10 md:self-stretch md:pin-surface";

/** The last pinned cell: a divider once the grid is scrolled (read from PinnedScroll's group). */
export const PIN_EDGE =
  "md:border-r md:border-r-transparent md:group-data-[scrolled=true]/pin:border-r-border";

/** The section swatches, light to dark, repeating: a spine part and its section header marker share one. */
export const SPINE_TONES = ["bg-accent-300", "bg-accent-500", "bg-accent-700"] as const;

/** The swatch of the block at `index` among a sheet's blocks (sectionSpans order). */
export function spineTone(index: number): string {
  return SPINE_TONES[index % SPINE_TONES.length];
}

/** The 3px left edge on a row with something to check: red for risk, amber for waiting (TONES). */
export const PROBLEM_EDGE = {
  risk: "border-l-[3px] border-l-[var(--red-500)]",
  waiting: "border-l-[3px] border-l-[var(--amber-500)]",
} as const;
