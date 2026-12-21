import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The width of the widest of many elements, kept current as they mount, unmount or change
 * size. Pass `measure` as the ref of every element to compare. `null` until something with
 * a width is measured (and in a test DOM, which has no layout), so callers keep a fallback.
 */
export function useWidestWidth(): { measure: (el: HTMLElement | null) => void; width: number | null } {
  const elements = useRef(new Set<HTMLElement>());
  const observer = useRef<ResizeObserver | null>(null);
  const [width, setWidth] = useState<number | null>(null);

  const recompute = useCallback(() => {
    let widest = 0;
    for (const el of elements.current) {
      if (!el.isConnected) {
        elements.current.delete(el);
        observer.current?.unobserve(el);
        continue;
      }
      widest = Math.max(widest, el.getBoundingClientRect().width);
    }
    const next = widest > 0 ? Math.ceil(widest) : null;
    setWidth((prev) => (prev === next ? prev : next));
  }, []);

  const measure = useCallback(
    (el: HTMLElement | null) => {
      if (!el) {
        // The element leaves the DOM right after its ref detaches.
        queueMicrotask(recompute);
        return;
      }
      elements.current.add(el);
      if (!observer.current && typeof ResizeObserver !== "undefined") {
        observer.current = new ResizeObserver(recompute);
      }
      observer.current?.observe(el);
      recompute();
    },
    [recompute],
  );

  useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
    },
    [],
  );

  return { measure, width };
}
