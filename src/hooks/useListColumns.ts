import { useMemo, useState } from "react";
import { useElementWidth } from "@/hooks/useElementWidth";
import { fitColumns, type ColumnChoices, type FitResult, type ListColumn } from "@/lib/listColumns/fitColumns";

const NONE: ColumnChoices = {};

export const listColumnsStorageKey = (listKey: string) => `showflow.columns.${listKey}`;

function readStored(key: string): ColumnChoices {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ColumnChoices = {};
    for (const [id, on] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof on === "boolean") out[id] = on;
    }
    return out;
  } catch {
    return {};
  }
}

function writeStored(key: string, choices: ColumnChoices | null) {
  try {
    if (choices === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(choices));
  } catch {
    // Private mode: the choice holds for this visit only.
  }
}

/**
 * Which columns of one list show: measures the list's own width and remembers the
 * person's ticks per list and per device (`showflow.columns.<listKey>`). Saved ids that no
 * longer name a column (the template stopped showing it) are ignored but kept, in case the
 * column comes back. Until the list is
 * measured, nothing is hidden.
 */
export function useListColumns(
  listKey: string,
  columns: ListColumn[],
  fixedWidth: number,
): {
  ref: (el: HTMLDivElement | null) => void;
  fit: FitResult;
  choices: ColumnChoices;
  setChoice: (id: string, on: boolean) => void;
  reset: () => void;
  /** Anything is saved for this list, ids of columns that are gone included. */
  canReset: boolean;
} {
  const key = listColumnsStorageKey(listKey);
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [state, setState] = useState(() => ({ key, stored: readStored(key) }));
  // A new list key reads that list's own saved choices. Setting state during render is React's
  // pattern for state that follows a prop: React re-renders at once, and this render already
  // uses no choices instead of the old list's.
  if (state.key !== key) setState({ key, stored: readStored(key) });
  const stored = state.key === key ? state.stored : NONE;
  const setStored = (next: ColumnChoices) => setState({ key, stored: next });

  const idsKey = columns.map((c) => c.id).join("|");
  const choices = useMemo(() => {
    const ids = new Set(idsKey.split("|"));
    const out: ColumnChoices = {};
    for (const [id, on] of Object.entries(stored)) if (ids.has(id)) out[id] = on;
    return out;
  }, [stored, idsKey]);

  const fit = fitColumns(columns, width > 0 ? width : Infinity, choices, fixedWidth);

  // Builds on everything saved, ids of columns the template hides right now included, so a
  // column a super-admin brings back keeps the person's earlier choice. Reset clears them all.
  const setChoice = (id: string, on: boolean) => {
    const next = { ...stored, [id]: on };
    setStored(next);
    writeStored(key, next);
  };
  const reset = () => {
    setStored({});
    writeStored(key, null);
  };

  return { ref, fit, choices, setChoice, reset, canReset: Object.keys(stored).length > 0 };
}
