import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Keys that scroll the page when nothing focused takes them. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/** Fields and controls keep their keys: typing or pressing Space there is not a scroll. */
function ownsKey(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return !!target.closest('input, textarea, select, button, a, [role="switch"], [role="slider"], [role="listbox"], [role="menu"]');
}

/** Pixels a single finger must travel before a swipe counts as the viewer scrolling. */
const SWIPE_THRESHOLD = 10;

/** Dialogs and popovers scroll on their own; a gesture there is not a scroll of the run. */
function inOverlay(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('[role="dialog"], [data-radix-popper-content-wrapper]');
}

/**
 * Keeps the current row in view while Follow is on. A vertical scroll the viewer makes (a mostly vertical
 * wheel, a mostly vertical one-finger swipe past a few pixels, or a scroll key) turns Follow
 * off; sideways scrolling (the share table scrolls sideways) and gestures inside a dialog or
 * popover do not. scrollIntoView itself fires none of those, so following never
 * switches itself off. Jump to now scrolls back and turns Follow on. Nothing scrolls while the
 * show is not live (`active` false).
 */
export function useFollowScroll(
  currentId: string | null,
  active: boolean,
): {
  follow: boolean;
  setFollow: (v: boolean) => void;
  jumpToNow: () => void;
  rowRef: (id: string) => (el: HTMLElement | null) => void;
} {
  const [follow, setFollow] = useState(true);
  const elements = useRef(new Map<string, HTMLElement>());
  const callbacks = useRef(new Map<string, (el: HTMLElement | null) => void>());

  /** A row its ref callback already centred in this commit, so the effect does not repeat it. */
  const centredOnMount = useRef<HTMLElement | null>(null);
  /**
   * The inputs of the last commit, for ref callbacks that outlive a render. A row that mounts in
   * the same commit that changes these sees the old values; the scroll effect covers that case.
   */
  const latest = useRef({ follow, active, currentId });
  useLayoutEffect(() => {
    latest.current = { follow, active, currentId };
  });

  const rowRef = useCallback((id: string) => {
    let cb = callbacks.current.get(id);
    if (!cb) {
      cb = (el: HTMLElement | null) => {
        if (!el) {
          elements.current.delete(id);
          return;
        }
        elements.current.set(id, el);
        // A current row that mounts after it became current (rows loaded late) is centred too.
        const now = latest.current;
        if (now.follow && now.active && now.currentId === id) {
          el.scrollIntoView({ block: 'center' });
          centredOnMount.current = el;
        }
      };
      callbacks.current.set(id, cb);
    }
    return cb;
  }, []);

  const scrollToCurrent = useCallback(() => {
    if (!active || !currentId) return;
    elements.current.get(currentId)?.scrollIntoView({ block: 'center' });
  }, [active, currentId]);

  useEffect(() => {
    if (!follow) return;
    if (active && currentId && centredOnMount.current === elements.current.get(currentId)) return;
    scrollToCurrent();
  }, [follow, active, currentId, scrollToCurrent]);

  // Runs after the effect above in every commit: a mount-time centre only covers its own commit.
  useEffect(() => {
    centredOnMount.current = null;
  });

  useEffect(() => {
    if (!active) return;
    const off = () => setFollow(false);
    let start: { x: number; y: number } | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!inOverlay(e.target) && Math.abs(e.deltaY) > Math.abs(e.deltaX)) off();
    };
    const onTouchStart = (e: TouchEvent) => {
      start = e.touches.length === 1 && !inOverlay(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 1) return;
      const dx = Math.abs(e.touches[0].clientX - start.x);
      const dy = Math.abs(e.touches[0].clientY - start.y);
      if (dy > SWIPE_THRESHOLD && dy > dx) {
        start = null;
        off();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !ownsKey(e.target) && !inOverlay(e.target)) off();
    };
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);

  const jumpToNow = useCallback(() => {
    if (follow) scrollToCurrent();
    else setFollow(true);
  }, [follow, scrollToCurrent]);

  return { follow, setFollow, jumpToNow, rowRef };
}
