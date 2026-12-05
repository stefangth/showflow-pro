import { useEffect } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { useDemo } from "@/features/demo/DemoContext";
import { isDemoAnchor } from "@/lib/demo/anchors";
import {
  DEMO_CLEAR_HIGHLIGHT_EVENT,
  DEMO_HIGHLIGHT_EVENT,
  DEMO_SPOT_CUE_MS,
  DEMO_SPOT_SCENE_MS,
  DEMO_SPOT_WAIT_MS,
  type DemoHighlightDetail,
} from "@/lib/demo/events";

const SPOT = "data-demo-spot";
const LABEL = "data-demo-label";

function matches(detail: DemoHighlightDetail): HTMLElement[] {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-demo-anchor="${detail.spot}"]`));
  if (detail.ids.length === 0) return all;
  const wanted = new Set(detail.ids);
  return all.filter((el) => (el.getAttribute("data-demo-ids") ?? "").split(" ").some((id) => wanted.has(id)));
}

function unmarkAll() {
  for (const el of Array.from(document.querySelectorAll(`[${SPOT}]`))) {
    el.removeAttribute(SPOT);
    el.removeAttribute(LABEL);
  }
}

/**
 * Points the shared app window at what a demo scene is about, and at what a cue just
 * changed. It marks the matching `data-demo-anchor` elements with `data-demo-spot`
 * (an attribute, so a React className change cannot wipe it); `src/index.css` draws the
 * ring, wash and label. Decoration only: no focus change, no pointer capture. Acts only
 * in a demo org, for someone who can operate the demo, and never in the pop-out.
 * Spec: docs/superpowers/specs/2026-12-04-demo-highlights-design.md
 */
export function DemoSpotlight(): null {
  const { isDemoOrg, isPopoutWindow } = useDemo();
  const { roles, isSuperAdmin, currentOrg } = useAuth();
  const active = isDemoOrg && (isSuperAdmin || roles.includes("admin")) && !isPopoutWindow;
  const orgId = currentOrg?.id ?? null;

  useEffect(() => {
    if (!active) return;
    let observer: MutationObserver | null = null;
    let frame: number | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let isScene = false;

    const clear = () => {
      observer?.disconnect();
      observer = null;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      timers.splice(0).forEach(clearTimeout);
      isScene = false;
      unmarkAll();
    };

    const onHighlight = (e: Event) => {
      const detail = (e as CustomEvent<DemoHighlightDetail>).detail;
      clear();
      if (!detail || !isDemoAnchor(detail.spot)) return;
      isScene = detail.kind === "scene";
      let scrolled = false;
      const mark = () => {
        const found = matches(detail);
        for (const el of found) {
          el.setAttribute(SPOT, detail.kind);
          if (detail.kind === "cue" && detail.label) el.setAttribute(LABEL, detail.label);
        }
        if (!scrolled && found[0]) {
          scrolled = true;
          const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
          found[0].scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
        }
        return found.length;
      };
      mark();
      // The spot may render late (a new page, a refetch) or remount: keep marking while live.
      // A busy page mutates often, so re-mark at most once per frame.
      observer = new MutationObserver(() => {
        if (frame !== null) return;
        frame = requestAnimationFrame(() => {
          frame = null;
          mark();
        });
      });
      observer.observe(document.body, { childList: true, subtree: true });
      timers.push(
        setTimeout(() => {
          if (!scrolled) {
            observer?.disconnect();
            observer = null;
          }
        }, DEMO_SPOT_WAIT_MS),
        setTimeout(clear, isScene ? DEMO_SPOT_SCENE_MS : DEMO_SPOT_CUE_MS),
      );
    };
    const onKey = (e: KeyboardEvent) => {
      // Radix layers preventDefault the Escape that closes them; leave the ring alone then.
      if (e.key === "Escape" && !e.defaultPrevented) clear();
    };
    const onPointer = () => {
      if (isScene) clear();
    };

    window.addEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
    window.addEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, clear);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener(DEMO_HIGHLIGHT_EVENT, onHighlight);
      window.removeEventListener(DEMO_CLEAR_HIGHLIGHT_EVENT, clear);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
      clear();
    };
  }, [active, orgId]);

  return null;
}
