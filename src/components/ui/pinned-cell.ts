/**
 * The class for a cell that stays put while its list scrolls sideways (the first column of a
 * list). It gets a right hairline only when an ancestor `group/list` says the list overflows
 * (`data-overflow="true"`). `TableHead`/`TableCell` apply it through their `pinned` prop; a
 * div-based list row uses it directly.
 */
export const PINNED = "sticky left-0 z-10 bg-card group-data-[overflow=true]/list:border-r";
