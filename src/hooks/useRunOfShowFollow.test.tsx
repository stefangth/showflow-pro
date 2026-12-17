import { describe, it, expect, vi, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { asSupabase } from "@/test/castHelpers";
import { useRunOfShowFollow } from "./useRunOfShowFollow";

type Json = Record<string, unknown>;

const NOW = Date.parse("2026-12-20T20:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();

function followJson(over: Json = {}): Json {
  return {
    sheet_id: "s1",
    state: "live",
    current_row_id: "r1",
    current_started_at: iso(NOW - 60_000),
    paused_at: null,
    paused_seconds: 0,
    show_started_at: iso(NOW - 600_000),
    planned_start_at: iso(NOW - 600_000),
    ended_at: null,
    session: 1,
    last_activity_at: iso(NOW - 60_000),
    updated_at: iso(NOW - 60_000),
    ...over,
  };
}

function liveJson(over: Json = {}): Json {
  return {
    ...followJson(),
    org_id: "o1",
    caller_user_id: "u1",
    step_seq: 3,
    keep_times: true,
    run_id: "run1",
    caller_name: "Ada Admin",
    ...over,
  };
}

/** Programmable RPC answers (per name, last one repeats) and a realtime stand-in. */
function makeClient(answers: Record<string, unknown>) {
  const rpcCalls: string[] = [];
  const channels: string[] = [];
  const tableReads: string[] = [];
  const statusCbs: ((status: string) => void)[] = [];
  const client = {
    rpc: vi.fn(async (fn: string) => {
      rpcCalls.push(fn);
      const a = answers[fn];
      if (typeof a === "function") return (a as () => unknown)();
      return a ?? { data: null, error: null };
    }),
    from(table: string) {
      tableReads.push(table);
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        then: (resolve: (r: unknown) => void) => resolve({ data: [], error: null }),
      };
      return q;
    },
    channel(name: string) {
      channels.push(name);
      const chan = {
        on: () => chan,
        subscribe: (cb?: (status: string) => void) => {
          if (cb) statusCbs.push(cb);
          return chan;
        },
      };
      return chan;
    },
    removeChannel: () => Promise.resolve("ok" as const),
  };
  /** Reports a channel status to every subscribed channel, as supabase-js would. */
  const status = (st: string) => act(() => statusCbs.forEach((cb) => cb(st)));
  return { client: asSupabase(client), rpcCalls, channels, tableReads, status };
}

const followAnswer = (state: Json, serverNow = iso(NOW)) => ({ data: { state, server_now: serverNow }, error: null });

function interval(queryClient: ReturnType<typeof renderHookWithProviders>["queryClient"]): number | false {
  const query = queryClient.getQueryCache().find({ queryKey: ["run-of-show", "follow", "s1"] })!;
  const fn = query.observers[0].options.refetchInterval as (q: unknown) => number | false;
  return fn(query);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("useRunOfShowFollow", () => {
  it("fetches nothing and subscribes to nothing while disabled", () => {
    const f = makeClient({});
    renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: false }, f.client));
    renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: false }, f.client));
    renderHookWithProviders(() => useRunOfShowFollow({ sheetId: null, staff: false, enabled: true }, f.client));
    expect(f.rpcCalls).toEqual([]);
    expect(f.channels).toEqual([]);
  });

  it("staff use B1's realtime live state and never poll the follow RPC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({
      run_of_show_live_state: { data: { ok: true, reason: null, state: liveJson(), server_now: iso(NOW) }, error: null },
    });
    const { result, queryClient } = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client),
    );
    await waitFor(() => expect(result.current.live?.state).toBe("live"));
    expect(result.current.live?.currentRowId).toBe("r1");
    expect(f.channels).toEqual(["rt-run-of-show-live-s1"]);
    expect(f.rpcCalls).not.toContain("run_of_show_follow_state");
    const follow = queryClient.getQueryCache().find({ queryKey: ["run-of-show", "follow", "s1"] });
    expect(follow?.state.dataUpdatedAt ?? 0).toBe(0);
  });

  it("artists poll the follow RPC under ['run-of-show','follow',sheetId], 5 s while live", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({ run_of_show_follow_state: followAnswer(followJson()) });
    const { result, queryClient } = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
    );
    await waitFor(() => expect(result.current.live?.state).toBe("live"));
    expect(f.rpcCalls).toEqual(["run_of_show_follow_state"]);
    expect(f.channels).toEqual([]);
    expect(result.current.live?.callerName).toBeNull();
    expect(interval(queryClient)).toBe(5_000);
  });

  it("artists poll every 5 s while paused and every 30 s when idle or ended", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    for (const [state, ms] of [
      ["paused", 5_000],
      ["idle", 30_000],
      ["ended", 30_000],
    ] as const) {
      const f = makeClient({
        run_of_show_follow_state: followAnswer(
          followJson({ state, ended_at: state === "ended" ? iso(NOW - 60_000) : null }),
        ),
      });
      const { result, queryClient } = renderHookWithProviders(() =>
        useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
      );
      await waitFor(() => expect(result.current.live?.state).toBe(state));
      expect(interval(queryClient)).toBe(ms);
    }
  });

  it("reads an abandoned run as ended at its last activity and polls at 30 s", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const lastActivity = iso(NOW - 13 * 3_600_000);
    const f = makeClient({
      run_of_show_follow_state: followAnswer(followJson({ last_activity_at: lastActivity })),
    });
    const { result, queryClient } = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
    );
    await waitFor(() => expect(result.current.live?.state).toBe("ended"));
    expect(result.current.live?.endedAt).toBe(lastActivity);
    expect(interval(queryClient)).toBe(30_000);
  });

  it("measures the offset from server_now and the request midpoint", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({ run_of_show_follow_state: followAnswer(followJson(), iso(NOW + 90_000)) });
    const { result } = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
    );
    await waitFor(() => expect(result.current.live).not.toBeNull());
    expect(result.current.offsetMs).toBe(90_000);
  });

  it("reports an error with no data, and reconnecting when a later poll fails", async () => {
    const error = new Error("down");
    let fail = true;
    const f = makeClient({
      run_of_show_follow_state: () => (fail ? { data: null, error } : followAnswer(followJson())),
    });
    const first = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
    );
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(first.result.current.reconnecting).toBe(false);
    expect(first.result.current.live).toBeNull();

    fail = false;
    const { result, queryClient } = renderHookWithProviders(() =>
      useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client),
    );
    await waitFor(() => expect(result.current.live).not.toBeNull());
    fail = true;
    await queryClient.refetchQueries({ queryKey: ["run-of-show", "follow", "s1"] });
    await waitFor(() => expect(result.current.reconnecting).toBe(true));
    expect(result.current.live?.state).toBe("live");
  });

  it("reports when the view last heard from the server, for staff and for artists", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({
      run_of_show_live_state: { data: { ok: true, reason: null, state: liveJson(), server_now: iso(NOW) }, error: null },
      run_of_show_follow_state: followAnswer(followJson()),
    });
    const staff = renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client));
    expect(staff.result.current.updatedAt).toBeNull();
    await waitFor(() => expect(staff.result.current.live).not.toBeNull());
    expect(staff.result.current.updatedAt?.getTime()).toBe(NOW);

    const artist = renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: false, enabled: true }, f.client));
    await waitFor(() => expect(artist.result.current.live).not.toBeNull());
    expect(artist.result.current.updatedAt?.getTime()).toBe(NOW);
    vi.setSystemTime(NOW + 5_000);
    await artist.queryClient.refetchQueries({ queryKey: ["run-of-show", "follow", "s1"] });
    await waitFor(() => expect(artist.result.current.updatedAt?.getTime()).toBe(NOW + 5_000));
  });

  it("staff never read B1's live log", async () => {
    const f = makeClient({
      run_of_show_live_state: { data: { ok: true, reason: null, state: liveJson(), server_now: iso(NOW) }, error: null },
    });
    const { result } = renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(f.tableReads).toEqual([]);
  });

  it("staff: tracking is on only while subscribed and the run is live, and the hook never ticks", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({
      run_of_show_live_state: { data: { ok: true, reason: null, state: liveJson(), server_now: iso(NOW) }, error: null },
    });
    let renders = 0;
    const { result } = renderHookWithProviders(() => {
      renders++;
      return useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client);
    });
    await waitFor(() => expect(result.current.live).not.toBeNull());
    expect(result.current.tracking).toBe(false);
    f.status("SUBSCRIBED");
    await waitFor(() => expect(result.current.tracking).toBe(true));
    expect(result.current.updatedAt?.getTime()).toBe(NOW);
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    const before = renders;
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(renders).toBe(before);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1); // only the once a minute clock
  });

  it("staff: an idle sheet is not tracking even with a healthy channel", async () => {
    const f = makeClient({
      run_of_show_live_state: {
        data: { ok: true, reason: null, state: { ...liveJson(), state: "idle" }, server_now: iso(NOW) },
        error: null,
      },
    });
    const { result } = renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    f.status("SUBSCRIBED");
    expect(result.current.live?.state).toBe("idle");
    expect(result.current.tracking).toBe(false);
  });

  it("staff: a dropped channel reads as reconnecting, stops Updated, and rereads on return", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const f = makeClient({
      run_of_show_live_state: { data: { ok: true, reason: null, state: liveJson(), server_now: iso(NOW) }, error: null },
    });
    const { result } = renderHookWithProviders(() => useRunOfShowFollow({ sheetId: "s1", staff: true, enabled: true }, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    // A status other than SUBSCRIBED before the first join is not a drop.
    f.status("TIMED_OUT");
    expect(result.current.reconnecting).toBe(false);

    vi.setSystemTime(NOW + 30_000);
    f.status("SUBSCRIBED");
    vi.setSystemTime(NOW + 90_000);
    for (const st of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]) {
      f.status(st);
      expect(result.current.reconnecting).toBe(true);
      // The last read stands, not the clock.
      expect(result.current.updatedAt?.getTime()).toBe(NOW);
    }
    expect(result.current.live?.state).toBe("live");

    const reads = f.rpcCalls.filter((c) => c === "run_of_show_live_state").length;
    f.status("SUBSCRIBED");
    expect(result.current.reconnecting).toBe(false);
    await waitFor(() => expect(f.rpcCalls.filter((c) => c === "run_of_show_live_state").length).toBe(reads + 1));
  });
});
