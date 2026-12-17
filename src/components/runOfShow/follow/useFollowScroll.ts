import { useCallback, useEffect, useRef, useState } from 'react';

/** Keys that scroll the page when nothing focused takes them. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/** Fields and controls keep their keys: typing or pressing Space there is not a scroll. */
function ownsKey(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return !!target.closest('input, textarea, select, button, a, [role="switch"], [role="slider"], [role="listbox"], [role="menu"]');
}

/**
 * Keeps the current row in view while Follow is on. A scroll the viewer makes (wheel, touch or a
 * scroll key) turns Follow off; scrollIntoView itself fires none of those, so following never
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

  const rowRef = useCallback((id: string) => {
    let cb = callbacks.current.get(id);
    if (!cb) {
      cb = (el: HTMLElement | null) => {
        if (el) elements.current.set(id, el);
        else elements.current.delete(id);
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
    if (follow) scrollToCurrent();
  }, [follow, scrollToCurrent]);

  useEffect(() => {
    if (!active) return;
    const off = () => setFollow(false);
    const onKey = (e: KeyboardEvent) => {
      if (SCROLL_KEYS.has(e.key) && !ownsKey(e.target)) off();
    };
    window.addEventListener('wheel', off, { passive: true });
    window.addEventListener('touchmove', off, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('wheel', off);
      window.removeEventListener('touchmove', off);
      window.removeEventListener('keydown', onKey);
    };
  }, [active]);

  const jumpToNow = useCallback(() => {
    if (follow) scrollToCurrent();
    else setFollow(true);
  }, [follow, scrollToCurrent]);

  return { follow, setFollow, jumpToNow, rowRef };
}
