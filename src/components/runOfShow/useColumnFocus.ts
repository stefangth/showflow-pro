import { useCallback, useSyncExternalStore } from "react";

/**
 * The editor grid's Focus pick (a column key, or null for All), remembered per person per
 * sheet in this browser. A view setting only: it never touches the stored column order.
 */
function storageKey(userId: string | null, sheetId: string | null): string {
  return `showflow.runOfShow.focus.${userId ?? "none"}.${sheetId ?? "none"}`;
}

const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useColumnFocus(
  userId: string | null,
  sheetId: string | null,
): [string | null, (key: string | null) => void] {
  const key = storageKey(userId, sheetId);
  const stored = useSyncExternalStore(subscribe, () => localStorage.getItem(key));
  const set = useCallback(
    (next: string | null) => {
      if (next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
      for (const notify of listeners) notify();
    },
    [key],
  );
  return [stored, set];
}
