import { useCallback, useEffect, useState } from "react";

/**
 * The content width of one element, kept current by a ResizeObserver. Measures the
 * element itself, never the window, so an open sidebar counts. 0 until measured.
 *
 * Returns a callback ref, so the measurement starts even when the element mounts after
 * the first render (a list that renders a skeleton first).
 */
export function useElementWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  // Measure once when the element attaches. Refs attach in the commit phase, before the browser
  // paints, so the first frame already has the right columns instead of showing all of them
  // and re-laying out when the observer fires. The measured lists carry no padding, so the
  // border box equals the content box the observer reports later.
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
      const next = entries[0]?.contentRect.width ?? 0;
      setWidth((prev) => (prev === next ? prev : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  return [ref, width];
}
