/**
 * Which columns of a list show at a given width. Pure, so every list shares one rule
 * (design canvas "Lists that fit any width: Columns menu", approved 2026-12-21):
 *
 * - The first column always shows. A false choice for it is ignored.
 * - A column the person ticked (`true`) always shows; one they unticked (`false`) never does.
 * - Untouched columns step aside only to fit, lowest `autoHide` first. Columns without an
 *   `autoHide` order never step aside on their own.
 * - A column with `foldInto` that steps aside is still shown, as a second line inside the
 *   column it folds into (when that column is shown).
 * - When what is left still does not fit, `overflow` is true and the list scrolls sideways.
 */
export interface ListColumn {
  id: string;
  label: string;
  /** Pixels the column needs, gap included. */
  minWidth: number;
  /** Step-aside order: 1 goes first. Omit and the column never auto-hides. */
  autoHide?: number;
  /** When hidden to fit, render as a second line in this column. */
  foldInto?: string;
}

/** true = ticked on, false = ticked off. A missing id is untouched. */
export type ColumnChoices = Record<string, boolean>;

export interface FitResult {
  /** In column order, the first column always included. */
  shown: string[];
  /** Columns stepped aside to fit, in the order they stepped aside. Folded ones included. */
  hiddenToFit: string[];
  /** The subset of `hiddenToFit` rendered as a second line in another shown column. */
  folded: string[];
  /** The shown columns are still wider than the available width. */
  overflow: boolean;
}

// Hides one column per pass and sums the widths again: quadratic, which is nothing for the
// ten or so columns a list has. Revisit if a list ever carries dozens.
export function fitColumns(
  columns: ListColumn[],
  available: number,
  choices: ColumnChoices,
  fixedWidth: number,
): FitResult {
  if (columns.length === 0) return { shown: [], hiddenToFit: [], folded: [], overflow: false };
  const firstId = columns[0].id;
  const candidates = columns.filter((c) => c.id === firstId || choices[c.id] !== false);
  const hidden = new Set<string>();
  const hiddenToFit: string[] = [];

  const width = () =>
    fixedWidth + candidates.reduce((sum, c) => (hidden.has(c.id) ? sum : sum + c.minWidth), 0);

  while (width() > available) {
    let next: ListColumn | undefined;
    for (const c of candidates) {
      if (c.id === firstId || hidden.has(c.id) || c.autoHide === undefined || choices[c.id] === true) continue;
      if (!next || c.autoHide < (next.autoHide as number)) next = c;
    }
    if (!next) break;
    hidden.add(next.id);
    hiddenToFit.push(next.id);
  }

  const shown = candidates.filter((c) => !hidden.has(c.id)).map((c) => c.id);
  const shownSet = new Set(shown);
  const folded = hiddenToFit.filter((id) => {
    const target = columns.find((c) => c.id === id)?.foldInto;
    return target !== undefined && shownSet.has(target);
  });
  return { shown, hiddenToFit, folded, overflow: width() > available };
}
