import { useState, useSyncExternalStore } from "react";

/** Below this width the sidebar starts as the narrow icon rail (Tailwind's `lg`). */
const WIDE_QUERY = "(min-width: 1024px)";
export const SIDEBAR_COLLAPSED_KEY = "showflow.sidebar.collapsed";

function subscribe(callback: () => void) {
  const mql = window.matchMedia(WIDE_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function readStored(): boolean | null {
  try {
    const v = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    return v === "true" ? true : v === "false" ? false : null;
  } catch {
    return null;
  }
}

/**
 * Whether the sidebar is collapsed to its icon rail. Until the person picks, it follows the
 * window: collapsed below 1024px, open above. Once they collapse or expand it by hand, that
 * choice is remembered on this device and wins at every width (Stefan, 2026-12-17).
 */
export function useSidebarCollapsed(): [boolean, (collapsed: boolean) => void] {
  const wide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
  const [chosen, setChosen] = useState<boolean | null>(readStored);
  const set = (collapsed: boolean) => {
    setChosen(collapsed);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Private mode: the choice holds for this visit only.
    }
  };
  return [chosen ?? !wide, set];
}
