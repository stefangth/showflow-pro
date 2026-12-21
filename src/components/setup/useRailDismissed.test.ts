import { describe, it, expect, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useRailDismissed } from "./useRailDismissed";

/**
 * Plan B Task 3: the setup rail's "Hide" action had no un-hide path anywhere
 * (the rail's `dismiss` writes a localStorage flag and nothing ever clears
 * it). `undismiss` is the missing other half.
 */
describe("useRailDismissed", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts not dismissed when no flag is set", () => {
    const { result } = renderHook(() => useRailDismissed("hireOrderSetup", "org-1"));
    expect(result.current[0]).toBe(false);
  });

  it("dismiss sets the flag and undismiss clears it again", () => {
    const { result } = renderHook(() => useRailDismissed("hireOrderSetup", "org-1"));
    const [, dismiss, undismiss] = result.current;

    act(() => dismiss());
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem("showflow.hireOrderSetup.hidden.org-1")).toBe("true");

    act(() => undismiss());
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem("showflow.hireOrderSetup.hidden.org-1")).toBeNull();
  });

  it("keeps each namespace's dismissal independent", () => {
    const { result: hireOrders } = renderHook(() => useRailDismissed("hireOrderSetup", "org-1"));
    const { result: bookings } = renderHook(() => useRailDismissed("bookingSetup", "org-1"));

    act(() => hireOrders.current[1]());
    expect(hireOrders.current[0]).toBe(true);
    expect(bookings.current[0]).toBe(false);

    act(() => hireOrders.current[2]());
    expect(hireOrders.current[0]).toBe(false);
  });

  it("propagates undismiss to every other mounted reader of the same key", () => {
    const { result: a } = renderHook(() => useRailDismissed("hireOrderSetup", "org-1"));
    const { result: b } = renderHook(() => useRailDismissed("hireOrderSetup", "org-1"));

    act(() => a.current[1]());
    expect(b.current[0]).toBe(true);

    act(() => a.current[2]());
    expect(b.current[0]).toBe(false);
  });
  describe("folded by default", () => {
    const key = "showflow.mini.runOfShow.hidden.org-1";

    it("starts folded with no flag, and opening it sticks even while the default stays folded", () => {
      const { result } = renderHook(() => useRailDismissed("mini.runOfShow", "org-1", { defaultDismissed: true }));
      expect(result.current[0]).toBe(true);
      act(() => result.current[2]());
      expect(result.current[0]).toBe(false);
      expect(localStorage.getItem(key)).toBe("false");
      act(() => result.current[1]());
      expect(result.current[0]).toBe(true);
      expect(localStorage.getItem(key)).toBe("true");
    });

    it("follows the default until the viewer picks", () => {
      const { result, rerender } = renderHook(({ folded }) => useRailDismissed("mini.runOfShow", "org-1", { defaultDismissed: folded }), {
        initialProps: { folded: false },
      });
      expect(result.current[0]).toBe(false);
      rerender({ folded: true });
      expect(result.current[0]).toBe(true);
    });

    it("keeps a hide from before, whatever the default", () => {
      localStorage.setItem(key, "true");
      const { result } = renderHook(() => useRailDismissed("mini.runOfShow", "org-1", { defaultDismissed: false }));
      expect(result.current[0]).toBe(true);
    });
  });
});
