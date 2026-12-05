import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent } from "@testing-library/react";
import { render } from "@/test/renderWithProviders";
import type { AuthContextType } from "@/features/auth/AuthContext";
import {
  DEMO_CLEAR_HIGHLIGHT_EVENT,
  DEMO_HIGHLIGHT_EVENT,
  DEMO_SPOT_CUE_MS,
  DEMO_SPOT_WAIT_MS,
  type DemoHighlightDetail,
} from "@/lib/demo/events";
import { ROUTES } from "@/config/app.config";
import { DemoSpotlight } from "./DemoSpotlight";

const org = (id: string, isDemo: boolean) => ({
  id, name: "n", slug: "s", status: "active" as const, is_demo: isDemo, org_kind: "production" as const, org_kind_set_at: null,
});

function highlight(detail: DemoHighlightDetail) {
  act(() => {
    window.dispatchEvent(new CustomEvent<DemoHighlightDetail>(DEMO_HIGHLIGHT_EVENT, { detail }));
  });
}

const scene = (spot: DemoHighlightDetail["spot"]): DemoHighlightDetail => ({ spot, ids: [], label: null, kind: "scene" });
const cue = (spot: DemoHighlightDetail["spot"], ids: string[], label = "Changed by: Artist accepts"): DemoHighlightDetail => ({
  spot, ids, label, kind: "cue",
});

/** Anchored elements live outside the React tree, as on a real page the spotlight does not own. */
function anchor(name: string, ids?: string, className = "row") {
  const el = document.createElement("div");
  el.setAttribute("data-demo-anchor", name);
  if (ids) el.setAttribute("data-demo-ids", ids);
  el.className = className;
  document.body.appendChild(el);
  return el;
}

const marked = () => Array.from(document.querySelectorAll("[data-demo-spot]"));

describe("DemoSpotlight", () => {
  let auth: Partial<AuthContextType>;

  beforeEach(() => {
    vi.useFakeTimers();
    auth = { currentOrg: org("o1", true), roles: ["admin"], isSuperAdmin: false };
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
    window.history.pushState({}, "", "/");
  });

  it("marks the anchor for a scene highlight", () => {
    const el = anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    expect(el.getAttribute("data-demo-spot")).toBe("scene");
    expect(el.hasAttribute("data-demo-label")).toBe(false);
  });

  it("narrows to ids and sets the label for a cue", () => {
    const a = anchor("today.feedRow", "b1");
    const b = anchor("today.feedRow", "x b2");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(cue("today.feedRow", ["b2"]));
    expect(a.hasAttribute("data-demo-spot")).toBe(false);
    expect(b.getAttribute("data-demo-spot")).toBe("cue");
    expect(b.getAttribute("data-demo-label")).toBe("Changed by: Artist accepts");
  });

  it("survives a className change", () => {
    const el = anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    el.className = "row arrive";
    el.className = "row";
    expect(el.getAttribute("data-demo-spot")).toBe("scene");
  });

  it("marks an element that mounts after the event", async () => {
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(cue("today.feedRow", ["b1"]));
    const el = anchor("today.feedRow", "b1");
    await act(async () => {
      await Promise.resolve();
    });
    // Observer work is batched to the next animation frame.
    act(() => vi.advanceTimersByTime(16));
    expect(el.getAttribute("data-demo-spot")).toBe("cue");
  });

  it("a new highlight cancels the old timer", () => {
    const a = anchor("today.feedRow", "a");
    const b = anchor("today.atRisk", "b");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(cue("today.feedRow", ["a"]));
    act(() => vi.advanceTimersByTime(9_000));
    highlight(cue("today.atRisk", ["b"]));
    expect(a.hasAttribute("data-demo-spot")).toBe(false);
    act(() => vi.advanceTimersByTime(2_000));
    expect(b.getAttribute("data-demo-spot")).toBe("cue");
    act(() => vi.advanceTimersByTime(DEMO_SPOT_CUE_MS - 2_000));
    expect(marked()).toHaveLength(0);
  });

  it("clears on Escape", () => {
    anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(marked()).toHaveLength(0);
  });

  it("keeps the ring when Escape closed something else first", () => {
    anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    const e = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    e.preventDefault();
    act(() => {
      window.dispatchEvent(e);
    });
    expect(marked()).toHaveLength(1);
  });

  it("clears on the clear event", () => {
    anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(cue("today.feed", []));
    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_CLEAR_HIGHLIGHT_EVENT));
    });
    expect(marked()).toHaveLength(0);
  });

  it("clears on pointerdown for a scene, not for a cue", () => {
    anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(cue("today.feed", []));
    fireEvent.pointerDown(document.body);
    expect(marked()).toHaveLength(1);
    highlight(scene("today.feed"));
    fireEvent.pointerDown(document.body);
    expect(marked()).toHaveLength(0);
  });

  it("clears on org change", () => {
    anchor("today.feed");
    const { rerender } = render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    auth.currentOrg = org("o2", true);
    rerender(<DemoSpotlight />);
    expect(marked()).toHaveLength(0);
  });

  it("gives up quietly when the anchor never appears", () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    render(<DemoSpotlight />, { authOverrides: auth });
    expect(() => highlight(scene("settings.responseWindow"))).not.toThrow();
    act(() => vi.advanceTimersByTime(DEMO_SPOT_WAIT_MS));
    expect(disconnect).toHaveBeenCalled();
    anchor("settings.responseWindow");
    expect(marked()).toHaveLength(0);
    disconnect.mockRestore();
  });

  it("does nothing outside a demo org", () => {
    const el = anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: { ...auth, currentOrg: org("o1", false) } });
    highlight(scene("today.feed"));
    expect(el.hasAttribute("data-demo-spot")).toBe(false);
  });

  it("does nothing for a member who cannot operate the demo", () => {
    const el = anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: { ...auth, roles: ["producer"] } });
    highlight(scene("today.feed"));
    expect(el.hasAttribute("data-demo-spot")).toBe(false);
  });

  it("does nothing in the pop-out window", () => {
    window.history.pushState({}, "", ROUTES.DEMO_RUN_OF_SHOW);
    const el = anchor("today.feed");
    render(<DemoSpotlight />, { authOverrides: auth });
    highlight(scene("today.feed"));
    expect(el.hasAttribute("data-demo-spot")).toBe(false);
  });
});
