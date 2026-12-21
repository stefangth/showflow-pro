import { useCallback, useEffect, useState } from "react";

/**
 * The border-box width of one element (padding and border included), kept current by a
 * ResizeObserver. Measures the element itself, never the window, so an open sidebar counts.
 * 0 until measured.
 *
 * Returns a callback ref, so the measurement starts even when the element mounts after
 * the first render (a list that renders a skeleton first).
 */
export function useElementWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  // Measure once when the element attaches. Refs attach in the commit phase, before the browser
  // paints, so the first frame already has the right columns instead of showing all of them
  // and re-laying out when the observer fires. The observer below reports the border box too.
  const ref = useCallback((node: T | null) => {
    setEl(node);
    if (node) {
      const next = node.getBoundingClientRect().width;
      setWidth((prev) => (prev === next ? prev : next));
    }
  }, []);

  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      // The border box, as at attach, so a list with padding or a border fits the same
      // in its first frame and later ones.
      const entry = entries[0];
      const next = entry?.borderBoxSize?.[0]?.inlineSize ?? entry?.contentRect.width ?? 0;
      setWidth((prev) => (prev === next ? prev : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  return [ref, width];
}
