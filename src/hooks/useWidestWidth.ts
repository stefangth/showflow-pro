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
  const mounted = useRef(false);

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
        queueMicrotask(() => {
          if (mounted.current) recompute();
        });
        return;
      }
      elements.current.add(el);
      observer.current?.observe(el);
      recompute();
    },
    [recompute],
  );

  // The observer lives in the effect, so a second mount (React StrictMode in dev) builds a
  // fresh one and watches every element already tracked.
  useEffect(() => {
    mounted.current = true;
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (mounted.current) recompute();
    });
    observer.current = ro;
    for (const el of elements.current) ro.observe(el);
    return () => {
      mounted.current = false;
      ro.disconnect();
      observer.current = null;
    };
  }, [recompute]);

  return { measure, width };
}
