/**
 * The class for a cell that stays put while its list scrolls sideways (the first column of a
 * list). It gets a right hairline only when an ancestor `group/list` says the list overflows
 * (`data-overflow="true"`). `TableHead`/`TableCell` apply it through their `pinned` prop; a
 * div-based list row uses it directly.
 *
 * It only sticks (and only paints its card) while that list overflows, so a table that fits looks
 * exactly as it would without the prop.
 *
 * The cell needs an opaque card so scrolled cells do not show through it. The row's own wash
 * (hover, selected) is laid back over that card by a `::before` layer behind the content, keyed
 * on the row's `group/row`, so a pinned cell still looks like part of its row. Every wash is gated
 * on the overflow too: while the list fits there is no card, the row's own wash shows through,
 * and a second wash would paint the first cell darker than the rest of its row. Class names stay
 * written out in full so Tailwind's scanner finds them.
 */

export const PINNED =
  "relative left-0 z-10 group-data-[overflow=true]/list:sticky group-data-[overflow=true]/list:bg-card " +
  "group-data-[overflow=true]/list:border-r " +
  "before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:content-[''] " +
  "group-data-[overflow=true]/list:group-hover/row:before:bg-muted/50 " +
  "group-data-[overflow=true]/list:group-data-[state=selected]/row:before:bg-muted";

/** For a div-based row that hovers with `hover:bg-hover-tint`: add to `PINNED` on its cell. */
export const PINNED_HOVER_TINT = "group-data-[overflow=true]/list:group-hover/row:before:bg-hover-tint";

/**
 * Add to `PINNED` on a header cell whose row sits on the translucent well tint, so the pinned
 * cell keeps that tint while the rows scroll under it.
 */
export const PINNED_ON_WELL = "group-data-[overflow=true]/list:before:bg-well-tint";
