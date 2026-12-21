import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** The nearest ancestor that scrolls the page vertically (AppLayout's main), else null. */
function scrollParent(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

/**
 * Whether a sticky bar is stuck. Put `sentinelRef` on an empty element right above the bar:
 * the bar is stuck once that line has scrolled past the top of the page's scroll box.
 */
export function useStuck<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [stuck, setStuck] = useState(false);
  const sentinelRef = useCallback((node: T | null) => setEl(node), []);
  const scroller = useRef<Element | null>(null);

  useLayoutEffect(() => {
    if (!el) return;
    scroller.current = scrollParent(el);
    const update = () => {
      // A sticky bar sticks at the scroll box's padding edge, not its border.
      const box = scroller.current;
      const top = box ? box.getBoundingClientRect().top + (parseFloat(getComputedStyle(box).paddingTop) || 0) : 0;
      setStuck(el.getBoundingClientRect().top < top);
    };
    update();
    // Scroll does not bubble: capture hears the page's scroll box, wherever it is.
    document.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      document.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [el]);

  return { sentinelRef, stuck };
}
