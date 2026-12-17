import { describe, it, expect, vi, afterEach } from "vitest";
import { waitFor } from "@testing-library/react";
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
  const client = {
    rpc: vi.fn(async (fn: string) => {
      rpcCalls.push(fn);
      const a = answers[fn];
      if (typeof a === "function") return (a as () => unknown)();
      return a ?? { data: null, error: null };
    }),
    from() {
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
      const chan = { on: () => chan, subscribe: () => chan };
      return chan;
    },
    removeChannel: () => Promise.resolve("ok" as const),
  };
  return { client: asSupabase(client), rpcCalls, channels };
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
});
