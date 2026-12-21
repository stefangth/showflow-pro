import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useColumnFocus } from "./useColumnFocus";

describe("useColumnFocus", () => {
  beforeEach(() => localStorage.clear());

  it("starts on All and remembers a pick per person per sheet", () => {
    const { result } = renderHook(() => useColumnFocus("u1", "s1"));
    expect(result.current[0]).toBeNull();
    act(() => result.current[1]("lights"));
    expect(result.current[0]).toBe("lights");
    expect(renderHook(() => useColumnFocus("u1", "s1")).result.current[0]).toBe("lights");
    expect(renderHook(() => useColumnFocus("u2", "s1")).result.current[0]).toBeNull();
    expect(renderHook(() => useColumnFocus("u1", "s2")).result.current[0]).toBeNull();
  });

  it("forgets the pick on All", () => {
    const { result } = renderHook(() => useColumnFocus("u1", "s1"));
    act(() => result.current[1]("pa"));
    act(() => result.current[1](null));
    expect(result.current[0]).toBeNull();
    expect(localStorage.length).toBe(0);
  });
});
