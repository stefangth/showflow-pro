import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useServerOffset } from "./useServerOffset";

const ms = (iso: string) => Date.parse(iso);

describe("useServerOffset (Decision 7, Review Focus 3)", () => {
  it("is serverNow minus the request midpoint", () => {
    const { result } = renderHook(() => useServerOffset("2026-12-20T20:03:16.000Z", ms("2026-12-20T20:01:46.000Z")));
    expect(result.current).toBe(90_000);
  });

  it("keeps the first offset for a repeated serverNow (a 304 hands back the old body)", () => {
    const { result, rerender } = renderHook(
      ({ serverNow, midpoint }: { serverNow: string | null; midpoint: number | null }) => useServerOffset(serverNow, midpoint),
      { initialProps: { serverNow: "2026-12-20T20:03:16.000Z", midpoint: ms("2026-12-20T20:01:46.000Z") } },
    );
    expect(result.current).toBe(90_000);
    rerender({ serverNow: "2026-12-20T20:03:16.000Z", midpoint: ms("2026-12-20T20:01:51.000Z") });
    expect(result.current).toBe(90_000);
  });

  it("updates when a new serverNow arrives", () => {
    const { result, rerender } = renderHook(
      ({ serverNow, midpoint }: { serverNow: string | null; midpoint: number | null }) => useServerOffset(serverNow, midpoint),
      { initialProps: { serverNow: "2026-12-20T20:03:16.000Z", midpoint: ms("2026-12-20T20:01:46.000Z") } },
    );
    rerender({ serverNow: "2026-12-20T20:03:21.000Z", midpoint: ms("2026-12-20T20:01:51.500Z") });
    expect(result.current).toBe(89_500);
  });

  it("is 0 before any answer and keeps the last offset when the inputs go null", () => {
    const { result, rerender } = renderHook(
      ({ serverNow, midpoint }: { serverNow: string | null; midpoint: number | null }) => useServerOffset(serverNow, midpoint),
      { initialProps: { serverNow: null as string | null, midpoint: null as number | null } },
    );
    expect(result.current).toBe(0);
    rerender({ serverNow: "2026-12-20T20:03:16.000Z", midpoint: ms("2026-12-20T20:01:46.000Z") });
    expect(result.current).toBe(90_000);
    rerender({ serverNow: null, midpoint: null });
    expect(result.current).toBe(90_000);
  });
});
