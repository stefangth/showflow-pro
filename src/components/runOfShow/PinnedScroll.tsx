import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * The sideways scroll box around a wide run of show (the editor grid, the read view, the share
 * page). Only the grid scrolls, never the page. A soft fade on the right edge says there is more,
 * and once scrolled the pinned columns get a divider (they read `data-scrolled` through the
 * `group/pin` group). The scroller is the box itself, or the table's own scroll wrapper when the
 * child is a table.
 */
export function PinnedScroll({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState({ scrolled: false, more: false });

  const update = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    const el = (box.querySelector("table")?.parentElement as HTMLElement | null) ?? box;
    const max = el.scrollWidth - el.clientWidth;
    // Band titles in the editor size themselves to the visible width.
    box.style.setProperty("--pin-view", `${el.clientWidth}px`);
    const next = { scrolled: el.scrollLeft > 1, more: max > 1 && el.scrollLeft < max - 1 };
    setState((s) => (s.scrolled === next.scrolled && s.more === next.more ? s : next));
  }, []);

  // Every render: a column added, hidden or resized changes the width without a resize event.
  useLayoutEffect(update);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    // Scroll does not bubble; capture catches the table wrapper's scroll too.
    box.addEventListener("scroll", update, true);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    ro?.observe(box);
    return () => {
      box.removeEventListener("scroll", update, true);
      ro?.disconnect();
    };
  }, [update]);

  return (
    <div className="group/pin relative" data-scrolled={state.scrolled ? "true" : "false"}>
      <div ref={ref} className="overflow-x-auto">
        {children}
      </div>
      {state.more && (
        <div
          aria-hidden="true"
          data-testid="scroll-fade"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-background to-transparent"
        />
      )}
    </div>
  );
}
