import { useLayoutEffect, type RefObject } from "react";

/**
 * Sets --ros-sticky-top on the page to the height of the band stuck at its top (the toolbar,
 * or the live bar with its docked row), so the grid's column labels stick right under it.
 */
export function useStickyTop(root: RefObject<HTMLElement>, band: HTMLElement | null) {
  useLayoutEffect(() => {
    const page = root.current;
    if (!page) return;
    if (!band) {
      page.style.removeProperty("--ros-sticky-top");
      return;
    }
    const set = () => page.style.setProperty("--ros-sticky-top", `${band.offsetHeight}px`);
    set();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(set);
    ro?.observe(band);
    return () => ro?.disconnect();
  }, [root, band]);
}
