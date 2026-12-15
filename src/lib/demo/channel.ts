import type { AppRole } from "@/config/app.config";
import type { Lang } from "@/i18n/config";
import { isDemoAnchor, type DemoAnchor } from "./anchors";

/** The demo script can live in its own browser window (the "pop-out") so the
 *  prospect never sees the script on a screen share. The two windows talk over a
 *  same-origin BroadcastChannel, one per demo org. Scene, prospect and volume are
 *  already shared through demo_state; this channel carries only what happens in
 *  the shared app window: page changes, the persona, cue effects and a refresh. */

/** window.open target name of the pop-out, so a second click reuses the window.
 *  Never shown to anyone. It keeps the old "run of show" value so a pop-out that is
 *  already open keeps being reused after the rename to "demo script". */
export const DEMO_POPOUT_WINDOW_NAME = "showflow-run-of-show";

export type DemoMsg =
  | { type: "navigate"; route: string }
  | { type: "viewAs"; role: AppRole | null }
  | { type: "openNotifications" }
  | { type: "showSend"; orderNo: string | null }
  /** Data changed in the other window (a cue, a reset): refetch. */
  | { type: "refresh" }
  /** The pop-out is up (sent on load, and as the reply to `ping`). */
  | { type: "popoutOpen" }
  | { type: "popoutClosed" }
  /** The app window asks whether a pop-out is already open (after a reload). */
  | { type: "ping" }
  /** The app window's language, so the pop-out's script and Reset match what the prospect sees. */
  | { type: "lang"; lang: Lang }
  /** Point the shared app window at a spot: a scene's subject, or the rows a cue changed. */
  | { type: "highlight"; spot: DemoAnchor; ids: string[]; label: string | null; kind: "scene" | "cue" }
  | { type: "clearHighlight" };

const ROLES: ReadonlyArray<AppRole | null> = ["admin", "producer", "artist", null];

/** Narrow an untrusted message (another tab, another build) to a DemoMsg. */
export function isDemoMsg(x: unknown): x is DemoMsg {
  if (!x || typeof x !== "object") return false;
  const m = x as Record<string, unknown>;
  switch (m.type) {
    case "navigate":
      // Same-origin app paths only: never a full URL.
      return typeof m.route === "string" && m.route.startsWith("/") && !m.route.startsWith("//");
    case "viewAs":
      return ROLES.includes(m.role as AppRole | null);
    case "lang":
      return m.lang === "en" || m.lang === "de";
    case "showSend":
      return m.orderNo === null || typeof m.orderNo === "string";
    case "highlight":
      return (
        isDemoAnchor(m.spot) &&
        Array.isArray(m.ids) &&
        m.ids.every((id) => typeof id === "string") &&
        (m.label === null || typeof m.label === "string") &&
        (m.kind === "scene" || m.kind === "cue")
      );
    case "clearHighlight":
    case "openNotifications":
    case "refresh":
    case "popoutOpen":
    case "popoutClosed":
    case "ping":
      return true;
    default:
      return false;
  }
}

export function demoChannelName(orgId: string): string {
  return `showflow-demo:${orgId}`;
}

export interface DemoChannel {
  post: (msg: DemoMsg) => void;
  close: () => void;
}

/** Open the org's channel. Messages that fail `isDemoMsg` are dropped. Where
 *  BroadcastChannel is missing, posting is a no-op and nothing is received. */
export function openDemoChannel(orgId: string, onMessage: (msg: DemoMsg) => void): DemoChannel {
  if (typeof BroadcastChannel === "undefined") return { post: () => {}, close: () => {} };
  const ch = new BroadcastChannel(demoChannelName(orgId));
  ch.onmessage = (e: MessageEvent) => {
    if (isDemoMsg(e.data)) onMessage(e.data);
  };
  return {
    post: (msg) => ch.postMessage(msg),
    close: () => ch.close(),
  };
}
