import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useJustArrived } from "./useJustArrived";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useJustArrived", () => {
  it("returns nothing on the first render, however many ids there are", () => {
    const { result } = renderHook(({ ids }) => useJustArrived(ids), { initialProps: { ids: ["a", "b"] } });
    expect(result.current.size).toBe(0);
  });

  it("returns an id that was not there on the previous render", () => {
    const { result, rerender } = renderHook(({ ids }) => useJustArrived(ids), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["a", "b"] });
    expect([...result.current]).toEqual(["b"]);
  });

  it("does not return an id that was there before, nor flag the set twice when the ids are unchanged", () => {
    const { result, rerender } = renderHook(({ ids }) => useJustArrived(ids), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["a", "b"] });
    rerender({ ids: ["a", "b"] });
    expect([...result.current]).toEqual(["b"]);
  });

  it("clears the id after ms", () => {
    const { result, rerender } = renderHook(({ ids }) => useJustArrived(ids, 3000), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["a", "b"] });
    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(result.current.has("b")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.has("b")).toBe(false);
  });

  it("gives each arrival its own clock", () => {
    const { result, rerender } = renderHook(({ ids }) => useJustArrived(ids, 3000), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["a", "b"] });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    rerender({ ids: ["a", "b", "c"] });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect([...result.current]).toEqual(["c"]);
  });

  it("flags an id again when it leaves and comes back", () => {
    const { result, rerender } = renderHook(({ ids }) => useJustArrived(ids, 3000), { initialProps: { ids: ["a"] } });
    rerender({ ids: [] });
    rerender({ ids: ["a"] });
    expect(result.current.has("a")).toBe(true);
  });

  it("clears its timers on unmount", () => {
    const { rerender, unmount } = renderHook(({ ids }) => useJustArrived(ids, 3000), { initialProps: { ids: ["a"] } });
    rerender({ ids: ["a", "b"] });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
