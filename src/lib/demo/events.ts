import type { DemoMsg } from "./channel";

/** Window events the demo script rail fires so a cue's effect shows up where the
 *  prospect is looking. Each listener re-checks that the active org is a demo org,
 *  so a stray dispatch can never pop chrome open on a real customer org. */

/** `drop_notifications` landed rows: open the notification bell. */
export const DEMO_OPEN_NOTIFICATIONS_EVENT = "demo:open-notifications";

/** Ring a spot in the shared app window (`detail`: spot, ids, label, kind). */
export const DEMO_HIGHLIGHT_EVENT = "demo:highlight";

/** Remove the current highlight. */
export const DEMO_CLEAR_HIGHLIGHT_EVENT = "demo:clear-highlight";

/** How long a cue's highlight stays on the page (the rail's "on screen" note matches it). */
export const DEMO_SPOT_CUE_MS = 10_000;
/** How long a scene's spot stays, unless the presenter clicks first. */
export const DEMO_SPOT_SCENE_MS = 10_000;
/** How long to wait for the spot to render before giving up. */
export const DEMO_SPOT_WAIT_MS = 3_000;

export type DemoHighlightDetail = Omit<Extract<DemoMsg, { type: "highlight" }>, "type">;

/** "Open the email" on the issue toast: open the captured send for the issued
 *  order (`detail.orderNo`), or the newest send when none names it. */
export const DEMO_SHOW_SEND_EVENT = "demo:show-send";

export interface DemoShowSendDetail {
  orderNo?: string | null;
}

interface PreviewableSend {
  subject: string | null;
  preview_html: string | null;
  created_at: string;
}

const newest = <T extends PreviewableSend>(list: T[]): T | null =>
  list.reduce<T | null>((a, b) => (a === null || Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a), null);

/** The send "Open the email" should show: the newest previewable send whose subject
 *  contains `orderNo`, else the newest previewable send. Null when nothing has a preview. */
export function pickSendToShow<T extends PreviewableSend>(sends: T[], orderNo?: string | null): T | null {
  const previewable = sends.filter((s) => s.preview_html);
  if (orderNo) {
    const match = newest(previewable.filter((s) => s.subject?.includes(orderNo)));
    if (match) return match;
  }
  return newest(previewable);
}
