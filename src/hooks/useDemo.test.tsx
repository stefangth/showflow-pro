import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createTestQueryClient } from "@/test/queryClient";
import { createFakeSupabase } from "@/test/supabaseFake";

// Approved fake in a hoisted holder (vi.mock is hoisted above imports), never a
// hand-rolled vi.mock chain. demo-ops answers through the fake's functions.invoke.
const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));

import { DEMO_FILL_REFETCH_MS, DEMO_RESET_REFETCH_MS, useResetDemo, useRunCue } from "./useDemo";

const invalidatedKeys = (spy: ReturnType<typeof vi.spyOn>) =>
  spy.mock.calls.map((c) => (c[0] as { queryKey?: unknown[] } | undefined)?.queryKey ?? "ALL");

describe("useDemo follow-up refetches", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fill cue success refetches today after the auto-draft delay", async () => {
    Object.assign(client, createFakeSupabase({ "fn:demo-ops": { data: { ok: true, affected: 2 }, error: null } }));
    const queryClient = createTestQueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHookWithProviders(() => useRunCue(), { queryClient });

    await act(() => result.current.mutateAsync({ orgId: "o1", cueId: "fill_date", lang: "en" }));
    spy.mockClear();

    await act(async () => { vi.advanceTimersByTime(DEMO_FILL_REFETCH_MS[0] - 1); });
    expect(spy).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(invalidatedKeys(spy)).toEqual(expect.arrayContaining([["autopilot"], ["hire-orders"]]));
    spy.mockClear();

    await act(async () => { vi.advanceTimersByTime(DEMO_FILL_REFETCH_MS[1] - DEMO_FILL_REFETCH_MS[0]); });
    expect(invalidatedKeys(spy)).toEqual(expect.arrayContaining([["autopilot"], ["hire-orders"]]));
  });

  it("other cues and a fill cue that changed nothing schedule no follow-up", async () => {
    Object.assign(client, createFakeSupabase({ "fn:demo-ops": { data: { ok: true, affected: 0, reason: "already_done" }, error: null } }));
    const queryClient = createTestQueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHookWithProviders(() => useRunCue(), { queryClient });

    await act(() => result.current.mutateAsync({ orgId: "o1", cueId: "fill_date", lang: "en" }));
    spy.mockClear();
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(spy).not.toHaveBeenCalled();
  });

  it("reset refetches after a short delay", async () => {
    Object.assign(client, createFakeSupabase({ "fn:demo-ops": { data: { ok: true }, error: null } }));
    const queryClient = createTestQueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHookWithProviders(() => useResetDemo(), { queryClient });

    await act(() => result.current.mutateAsync({ orgId: "o1", volume: "full", resetState: true }));
    // Immediately on success: the whole cache.
    expect(invalidatedKeys(spy)).toEqual(["ALL"]);
    spy.mockClear();

    await act(async () => { vi.advanceTimersByTime(DEMO_RESET_REFETCH_MS); });
    expect(invalidatedKeys(spy)).toEqual(["ALL"]);
  });

  it("clears pending follow-ups on unmount", async () => {
    Object.assign(client, createFakeSupabase({ "fn:demo-ops": { data: { ok: true }, error: null } }));
    const queryClient = createTestQueryClient();
    const spy = vi.spyOn(queryClient, "invalidateQueries");
    const { result, unmount } = renderHookWithProviders(() => useResetDemo(), { queryClient });

    await act(() => result.current.mutateAsync({ orgId: "o1", volume: "full" }));
    spy.mockClear();
    unmount();
    vi.advanceTimersByTime(DEMO_RESET_REFETCH_MS);
    expect(spy).not.toHaveBeenCalled();
  });
});
