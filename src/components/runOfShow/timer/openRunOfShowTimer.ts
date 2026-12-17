import { runOfShowTimerPath } from '@/config/app.config';

/**
 * Opens the in-app speaker timer in its own named window (Decision 16): one window per sheet,
 * so a second click focuses the same monitor window rather than stacking new ones.
 */
export function openRunOfShowTimer(showDateId: string, sheetId: string): void {
  // No 'noopener': it makes the browser ignore the name and open a new window each time. The
  // page is same-origin, so keeping the opener exposes nothing.
  window.open(runOfShowTimerPath(showDateId), `run-of-show-timer-${sheetId}`);
}
