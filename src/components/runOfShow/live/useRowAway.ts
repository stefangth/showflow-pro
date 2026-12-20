import { useEffect, useState, type RefObject } from 'react';

/**
 * Whether a row has scrolled out of sight: above the bottom of the sticky live bar, or below
 * the window. Checked on any scroll (capture, so the app's own scroller counts), on resize and
 * twice a second, at most once a frame. A row with no size (not laid out yet) counts as in view, so nothing
 * docks before the page has drawn.
 */
export function useRowAway(el: HTMLElement | null, bar: RefObject<HTMLElement | null>): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      if (r.height === 0) {
        setAway(false);
        return;
      }
      const top = bar.current?.getBoundingClientRect().bottom ?? 0;
      setAway(r.bottom <= top || r.top >= window.innerHeight);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    schedule();
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    // Layout can move the row without a scroll event (a row above grows, a note opens, a jump
    // lands while the dock is still drawn), so a slow check backs up the listeners.
    const timer = window.setInterval(schedule, 500);
    return () => {
      window.clearInterval(timer);
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [el, bar]);
  // No row (not live, or not mounted) is never away, whatever the last check said.
  return !!el && away;
}
