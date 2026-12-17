import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { SIDEBAR_COLLAPSED_KEY, useSidebarCollapsed } from "./useSidebarCollapsed";

function setWide(wide: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    matches: wide,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

describe("useSidebarCollapsed", () => {
  beforeEach(() => window.localStorage.removeItem(SIDEBAR_COLLAPSED_KEY));
  afterEach(() => vi.restoreAllMocks());

  it("starts open on a wide window and collapsed on a narrow one", () => {
    setWide(true);
    expect(renderHook(() => useSidebarCollapsed()).result.current[0]).toBe(false);
    setWide(false);
    expect(renderHook(() => useSidebarCollapsed()).result.current[0]).toBe(true);
  });

  it("remembers a manual choice and lets it win at any width", () => {
    setWide(false);
    const { result } = renderHook(() => useSidebarCollapsed());
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("false");
    // A fresh mount (next visit) keeps it.
    expect(renderHook(() => useSidebarCollapsed()).result.current[0]).toBe(false);
  });
});
