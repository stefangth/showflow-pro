import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ListColumn } from "@/lib/listColumns/fitColumns";
import { listColumnsStorageKey, useListColumns } from "./useListColumns";

let mockWidth = 0;
vi.mock("@/hooks/useElementWidth", () => ({
  useElementWidth: () => [() => {}, mockWidth],
}));

const COLUMNS: ListColumn[] = [
  { id: "first", label: "Name", minWidth: 180 },
  { id: "sub", label: "Sub-program", minWidth: 160, autoHide: 2, foldInto: "first" },
  { id: "cat", label: "Category", minWidth: 140, autoHide: 1 },
  { id: "slots", label: "Slots", minWidth: 90 },
];
const KEY = listColumnsStorageKey("test");

describe("useListColumns", () => {
  beforeEach(() => {
    mockWidth = 0;
    window.localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uses one storage key per list", () => {
    expect(KEY).toBe("showflow.columns.test");
  });

  it("reads saved choices", () => {
    window.localStorage.setItem(KEY, '{"cat":true}');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.choices).toEqual({ cat: true });
  });

  it("setChoice saves", () => {
    mockWidth = 2000;
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    act(() => result.current.setChoice("cat", false));
    expect(window.localStorage.getItem(KEY)).toBe('{"cat":false}');
    expect(result.current.fit.shown).not.toContain("cat");
  });

  it("reset clears", () => {
    window.localStorage.setItem(KEY, '{"cat":true}');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    act(() => result.current.reset());
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(result.current.choices).toEqual({});
  });

  it("corrupt storage is ignored", () => {
    window.localStorage.setItem(KEY, "not json");
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.choices).toEqual({});
  });

  it("a foreign shape is ignored", () => {
    window.localStorage.setItem(KEY, '["cat",{"sub":"yes"}]');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.choices).toEqual({});
  });

  it("stale ids are ignored", () => {
    window.localStorage.setItem(KEY, '{"gone":true}');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.choices).toEqual({});
  });

  it("stale ids still let Reset clear them", () => {
    window.localStorage.setItem(KEY, '{"gone":true}');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.canReset).toBe(true);
    act(() => result.current.reset());
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(result.current.canReset).toBe(false);
  });

  it("a tick keeps the saved choice of a column the template hides for now", () => {
    window.localStorage.setItem(KEY, '{"gone":true}');
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    act(() => result.current.setChoice("cat", false));
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? "{}")).toEqual({ gone: true, cat: false });
    expect(result.current.choices).toEqual({ cat: false });
  });

  it("nothing stored means nothing to reset", () => {
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.canReset).toBe(false);
  });

  it("width 0 hides nothing", () => {
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    expect(result.current.fit.hiddenToFit).toEqual([]);
  });

  it("storage that throws on write", () => {
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const { result } = renderHook(() => useListColumns("test", COLUMNS, 150));
    act(() => result.current.setChoice("cat", false));
    expect(result.current.choices).toEqual({ cat: false });
  });

  it("reads the new list's choices when the list key changes", () => {
    window.localStorage.setItem(KEY, '{"cat":true}');
    window.localStorage.setItem(listColumnsStorageKey("other"), '{"slots":false}');
    const { result, rerender } = renderHook(({ k }) => useListColumns(k, COLUMNS, 150), {
      initialProps: { k: "test" },
    });
    expect(result.current.choices).toEqual({ cat: true });
    rerender({ k: "other" });
    expect(result.current.choices).toEqual({ slots: false });
    act(() => result.current.setChoice("cat", false));
    expect(JSON.parse(window.localStorage.getItem(listColumnsStorageKey("other")) ?? "{}")).toEqual({ slots: false, cat: false });
    expect(JSON.parse(window.localStorage.getItem(KEY) ?? "{}")).toEqual({ cat: true });
  });
});
