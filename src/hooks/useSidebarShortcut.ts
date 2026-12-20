import { useEffect, useRef } from "react";

/** The key that collapses and expands the desktop sidebar. */
export const SIDEBAR_SHORTCUT_KEY = "[";

/** Focus in a field means the person is typing, so the key is text, not a shortcut. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}

/** An open dialog or menu owns the keyboard, even when focus slipped to the body behind it. */
function overlayOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]',
    ) !== null
  );
}

/**
 * Toggles the sidebar on `[` from anywhere in the app. Ignored while typing, while a dialog
 * or menu is open, and with meta or ctrl held (except AltGr, where the layout needs it). The run of show live keys (Space, the
 * arrows, P) do not overlap with it.
 */
export function useSidebarShortcut(toggle: () => void): void {
  const latest = useRef(toggle);
  useEffect(() => {
    latest.current = toggle;
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key !== SIDEBAR_SHORTCUT_KEY) return;
      // The layout decides which modifiers type "[": AltGr+8 on a German PC keyboard (reported
      // as ctrl and alt together) and Option+5 on a German Mac (alt). Those presses typed the
      // key, so they count. Only meta, or ctrl without alt, is a modified press.
      if (e.defaultPrevented || e.isComposing || e.repeat || e.metaKey || (e.ctrlKey && !e.altKey)) return;
      if (isTypingTarget(e.target) || overlayOpen()) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);
}
