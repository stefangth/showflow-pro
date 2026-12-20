import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, fireEvent } from "@testing-library/react";
import { SIDEBAR_SHORTCUT_KEY, useSidebarShortcut } from "./useSidebarShortcut";

function press(target: Element = document.body, init: KeyboardEventInit = {}) {
  fireEvent.keyDown(target, { key: SIDEBAR_SHORTCUT_KEY, ...init });
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("useSidebarShortcut", () => {
  it("toggles on [ pressed anywhere on the page", () => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    press();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("ignores other keys and modified presses", () => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    fireEvent.keyDown(document.body, { key: "]" });
    press(document.body, { ctrlKey: true });
    press(document.body, { metaKey: true });
    expect(toggle).not.toHaveBeenCalled();
  });

  it("toggles on [ typed with AltGr or Option, as on German keyboards", () => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    // AltGr+8 on Windows and Linux arrives as ctrl and alt together.
    press(document.body, { ctrlKey: true, altKey: true });
    // Option+5 on a German Mac.
    press(document.body, { altKey: true });
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["input", () => document.createElement("input")],
    ["textarea", () => document.createElement("textarea")],
    ["select", () => document.createElement("select")],
    [
      "contenteditable",
      () => {
        const el = document.createElement("div");
        el.setAttribute("contenteditable", "true");
        return el;
      },
    ],
  ])("ignores [ typed into a %s", (_name, make) => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    const el = make();
    document.body.appendChild(el);
    press(el);
    expect(toggle).not.toHaveBeenCalled();
  });

  it.each(["dialog", "alertdialog", "menu"])("ignores [ while a %s is open", (role) => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    const el = document.createElement("div");
    el.setAttribute("role", role);
    el.setAttribute("data-state", "open");
    document.body.appendChild(el);
    press();
    expect(toggle).not.toHaveBeenCalled();
  });

  it("ignores a press another handler already claimed", () => {
    const toggle = vi.fn();
    renderHook(() => useSidebarShortcut(toggle));
    const el = document.createElement("button");
    el.addEventListener("keydown", (e) => e.preventDefault());
    document.body.appendChild(el);
    press(el);
    expect(toggle).not.toHaveBeenCalled();
  });

  it("always calls the latest toggle and stops listening on unmount", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(({ fn }) => useSidebarShortcut(fn), {
      initialProps: { fn: first },
    });
    rerender({ fn: second });
    press();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    unmount();
    press();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
