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
  const ref = useCallback((node: T | null) => setEl(node), []);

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
