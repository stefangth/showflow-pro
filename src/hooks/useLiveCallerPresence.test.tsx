import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { asSupabase } from "@/test/castHelpers";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
import { useLiveCallerPresence } from "./useLiveCallerPresence";

function liveState(over: Partial<RunOfShowLiveState> = {}): RunOfShowLiveState {
  return {
    sheetId: "s1",
    state: "live",
    currentRowId: "r1",
    currentStartedAt: "2026-12-16T19:30:00Z",
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: "2026-12-16T19:30:00Z",
    plannedStartAt: "2026-12-16T19:30:00Z",
    endedAt: null,
    callerUserId: "caller",
    stepSeq: 1,
    keepTimes: true,
    runId: "run1",
    session: 1,
    updatedAt: "2026-12-16T19:30:00Z",
    lastActivityAt: "2026-12-16T19:30:00Z",
    callerName: null,
    ...over,
  };
}

/** A presence stand-in: the test sets who is present and fires sync, as Realtime would. */
function makeClient() {
  const opened: { name: string; opts: unknown }[] = [];
  const tracked: unknown[] = [];
  let untracked = 0;
  const removed: unknown[] = [];
  let present: Record<string, { user_id: string }[]> = {};
  let sync: (() => void) | null = null;
  let status: ((s: string) => void) | null = null;
  const client = {
    channel(name: string, opts?: unknown) {
      opened.push({ name, opts });
      const chan = {
        on(type: string, filter: { event: string }, cb: () => void) {
          if (type === "presence" && filter.event === "sync") sync = cb;
          return chan;
        },
        subscribe(cb?: (s: string) => void) {
          status = cb ?? null;
          return chan;
        },
        track(payload: unknown) {
          tracked.push(payload);
          return Promise.resolve("ok");
        },
        untrack() {
          untracked += 1;
          return Promise.resolve("ok");
        },
        presenceState() {
          return present;
        },
      };
      return chan;
    },
    removeChannel(ch: unknown) {
      removed.push(ch);
      return Promise.resolve("ok" as const);
    },
  };
  return {
    client: asSupabase(client),
    opened,
    tracked,
    removed,
    untrackedCount: () => untracked,
    subscribed: () => act(() => status?.("SUBSCRIBED")),
    setPresent: (ids: string[]) =>
      act(() => {
        present = Object.fromEntries(ids.map((id) => [id, [{ user_id: id }]]));
        sync?.();
      }),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useLiveCallerPresence", () => {
  it("opens nothing and reports null while not live", () => {
    const f = makeClient();
    const ended = renderHook(() => useLiveCallerPresence("s1", liveState({ state: "ended" }), "me", f.client));
    const none = renderHook(() => useLiveCallerPresence("s1", null, "me", f.client));
    expect(f.opened).toHaveLength(0);
    expect(ended.result.current).toEqual({ callerOnline: false, absentSeconds: null });
    expect(none.result.current).toEqual({ callerOnline: false, absentSeconds: null });
  });

  it("the caller's own client joins with its user id as key and tracks { user_id }", () => {
    const f = makeClient();
    const { result, unmount } = renderHook(() =>
      useLiveCallerPresence("s1", liveState({ callerUserId: "me" }), "me", f.client),
    );
    expect(f.opened).toEqual([{ name: "run-of-show-live:s1", opts: { config: { presence: { key: "me" } } } }]);
    f.subscribed();
    expect(f.tracked).toEqual([{ user_id: "me" }]);
    expect(result.current).toEqual({ callerOnline: true, absentSeconds: 0 });
    unmount();
    expect(f.removed).toHaveLength(1);
  });

  it("another editor does not track and sees the caller online while present", () => {
    const f = makeClient();
    const { result } = renderHook(() => useLiveCallerPresence("s1", liveState(), "me", f.client));
    f.subscribed();
    expect(f.tracked).toHaveLength(0);
    f.setPresent(["me", "caller"]);
    expect(result.current).toEqual({ callerOnline: true, absentSeconds: 0 });
  });

  it("counts absent seconds from the moment the caller leaves", () => {
    vi.useFakeTimers();
    const f = makeClient();
    const { result } = renderHook(() => useLiveCallerPresence("s1", liveState(), "me", f.client));
    f.setPresent(["caller"]);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(result.current.absentSeconds).toBe(0);
    f.setPresent([]);
    expect(result.current).toEqual({ callerOnline: false, absentSeconds: 0 });
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current).toEqual({ callerOnline: false, absentSeconds: 31 });
    f.setPresent(["caller"]);
    expect(result.current).toEqual({ callerOnline: true, absentSeconds: 0 });
  });

  it("counts from mount when the caller was never seen", () => {
    vi.useFakeTimers();
    const f = makeClient();
    const { result } = renderHook(() => useLiveCallerPresence("s1", liveState(), "me", f.client));
    act(() => {
      vi.advanceTimersByTime(4_000);
    });
    expect(result.current).toEqual({ callerOnline: false, absentSeconds: 4 });
  });

  it("starts tracking on take over and stops when the call passes on", () => {
    const f = makeClient();
    const { rerender } = renderHook(
      ({ caller }: { caller: string }) =>
        useLiveCallerPresence("s1", liveState({ callerUserId: caller }), "me", f.client),
      { initialProps: { caller: "caller" } },
    );
    f.subscribed();
    expect(f.tracked).toHaveLength(0);
    rerender({ caller: "me" });
    expect(f.tracked).toEqual([{ user_id: "me" }]);
    rerender({ caller: "someone" });
    expect(f.untrackedCount()).toBe(1);
    // One channel for the whole run: the caller changing does not rejoin.
    expect(f.opened).toHaveLength(1);
  });
});
