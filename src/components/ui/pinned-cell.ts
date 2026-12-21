/**
 * The class for a cell that stays put while its list scrolls sideways (the first column of a
 * list). It gets a right hairline only when an ancestor `group/list` says the list overflows
 * (`data-overflow="true"`). `TableHead`/`TableCell` apply it through their `pinned` prop; a
 * div-based list row uses it directly.
 */
export const PINNED = "sticky left-0 z-10 bg-card group-data-[overflow=true]/list:border-r";

/**
 * Add to `PINNED` on a header cell whose row sits on the translucent well tint, so the pinned
 * cell keeps that tint while the rows scroll under it.
 */
export const PINNED_ON_WELL =
  "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:bg-well-tint before:content-['']";
