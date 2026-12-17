import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { asSupabase } from "@/test/castHelpers";
import i18n from "@/i18n";
import { useRunOfShowLive, useServerNow } from "./useRunOfShowLive";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

type Json = Record<string, unknown>;

function stateJson(over: Json = {}): Json {
  return {
    sheet_id: "s1",
    org_id: "o1",
    state: "live",
    current_row_id: "r1",
    current_started_at: new Date().toISOString(),
    paused_at: null,
    paused_seconds: 0,
    show_started_at: new Date().toISOString(),
    planned_start_at: new Date().toISOString(),
    ended_at: null,
    caller_user_id: "u1",
    step_seq: 3,
    keep_times: true,
    run_id: "run1",
    session: 1,
    last_activity_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    caller_name: "Ada Admin",
    ...over,
  };
}

function rpcResult(ok: boolean, reason: string | null, state: Json, serverNow = new Date().toISOString()) {
  return { data: { ok, reason, state, server_now: serverNow }, error: null };
}

interface Sub {
  config: { event: string; schema: string; table: string; filter?: string };
  fire: () => void;
}

/**
 * A client with programmable RPC answers (per name, a queue, last one repeats), the log
 * table, and a realtime stand-in that records the postgres_changes listeners.
 */
function makeClient(answers: Record<string, unknown[]>) {
  const subs: Sub[] = [];
  const channels: string[] = [];
  const removed: unknown[] = [];
  const rpcCalls: { fn: string; args: Json }[] = [];
  const logReads: Json[] = [];
  const statusCbs: ((status: string) => void)[] = [];
  const rpc = vi.fn(async (fn: string, args: Json) => {
    rpcCalls.push({ fn, args });
    const queue = answers[fn] ?? [];
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (typeof next === "function") return (next as () => unknown)();
    return next ?? { data: null, error: null };
  });
  const client = {
    rpc,
    from(table: string) {
      const filters: Json = { table };
      const q = {
        select: () => q,
        eq: (c: string, v: unknown) => {
          filters[c] = v;
          return q;
        },
        order: () => q,
        then: (resolve: (r: unknown) => void) => {
          logReads.push({ ...filters });
          resolve({ data: [{ row_id: "r1", started_at: "2026-12-16T19:30:00Z", ended_at: null, paused_seconds: 0 }], error: null });
        },
      };
      return q;
    },
    channel(name: string) {
      channels.push(name);
      const chan = {
        on(_type: string, config: Sub["config"], cb: () => void) {
          subs.push({ config, fire: cb });
          return chan;
        },
        subscribe(cb?: (status: string) => void) {
          if (cb) statusCbs.push(cb);
          return chan;
        },
      };
      return chan;
    },
    removeChannel(ch: unknown) {
      removed.push(ch);
      // supabase-js reports CLOSED to the channel's callback as it is removed.
      statusCbs.forEach((cb) => cb("CLOSED"));
      return Promise.resolve("ok" as const);
    },
  };
  const status = (st: string) => act(() => statusCbs.forEach((cb) => cb(st)));
  return { client: asSupabase(client), subs, channels, removed, rpcCalls, logReads, status };
}

const stateCalls = (calls: { fn: string }[]) => calls.filter((c) => c.fn === "run_of_show_live_state").length;

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
});

describe("useRunOfShowLive", () => {
  it("subscribes to nothing and reads nothing while disabled", () => {
    const f = makeClient({});
    renderHookWithProviders(() => useRunOfShowLive("s1", false, f.client));
    renderHookWithProviders(() => useRunOfShowLive(null, true, f.client));
    expect(f.subs).toHaveLength(0);
    expect(f.channels).toHaveLength(0);
    expect(f.rpcCalls).toHaveLength(0);
  });

  it("loads the state and the run's log", async () => {
    const f = makeClient({ run_of_show_live_state: [rpcResult(true, null, stateJson())] });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.live?.stepSeq).toBe(3));
    expect(result.current.live?.callerName).toBe("Ada Admin");
    await waitFor(() => expect(result.current.log).toHaveLength(1));
    expect(f.logReads[0]).toMatchObject({ table: "run_of_show_live_log", sheet_id: "s1", run_id: "run1" });
  });

  describe("clock offset (Review Focus 3)", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("is server_now minus the request midpoint", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const t0 = Date.parse("2026-12-16T19:00:00.000Z");
      vi.setSystemTime(t0);
      // The server clock runs 90 s ahead; the round trip takes 200 ms, the server answers at its middle.
      const f = makeClient({
        run_of_show_live_state: [
          () => {
            vi.setSystemTime(t0 + 200);
            return rpcResult(true, null, stateJson(), new Date(t0 + 100 + 90_000).toISOString());
          },
        ],
      });
      const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
      await waitFor(() => expect(result.current.live).not.toBeNull());
      expect(result.current.offsetMs).toBe(90_000);
    });
  });

  it("listens to INSERT and UPDATE on this sheet's live row only, and refetches state and log", async () => {
    const f = makeClient({ run_of_show_live_state: [rpcResult(true, null, stateJson())] });
    const { result, unmount } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.log).toHaveLength(1));
    expect(f.channels).toEqual(["rt-run-of-show-live-s1"]);
    expect(f.subs.map((s) => s.config)).toEqual([
      { event: "INSERT", schema: "public", table: "run_of_show_live", filter: "sheet_id=eq.s1" },
      { event: "UPDATE", schema: "public", table: "run_of_show_live", filter: "sheet_id=eq.s1" },
    ]);
    const statesBefore = stateCalls(f.rpcCalls);
    const logsBefore = f.logReads.length;
    act(() => f.subs[1].fire());
    await waitFor(() => expect(stateCalls(f.rpcCalls)).toBe(statesBefore + 1));
    await waitFor(() => expect(f.logReads.length).toBe(logsBefore + 1));
    act(() => f.subs[0].fire());
    await waitFor(() => expect(stateCalls(f.rpcCalls)).toBe(statesBefore + 2));
    unmount();
    expect(f.removed).toHaveLength(1);
  });

  it("skips the log read with withLog: false and reads it by default", async () => {
    const f = makeClient({ run_of_show_live_state: [rpcResult(true, null, stateJson())] });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client, { withLog: false }));
    await waitFor(() => expect(result.current.live?.runId).toBe("run1"));
    await new Promise((r) => setTimeout(r, 20));
    expect(f.logReads).toHaveLength(0);
    expect(result.current.log).toEqual([]);
  });

  it("reports the channel status, when it first joined, and the last event", async () => {
    const f = makeClient({ run_of_show_live_state: [rpcResult(true, null, stateJson())] });
    let on = true;
    const { result, rerender } = renderHookWithProviders(() => useRunOfShowLive("s1", on, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    expect(result.current.realtime).toEqual({ status: null, everSubscribed: false, lastEventAt: 0 });
    f.status("SUBSCRIBED");
    expect(result.current.realtime).toMatchObject({ status: "SUBSCRIBED", everSubscribed: true });
    f.status("CHANNEL_ERROR");
    expect(result.current.realtime).toMatchObject({ status: "CHANNEL_ERROR", everSubscribed: true });
    act(() => f.subs[1].fire());
    expect(result.current.realtime.lastEventAt).toBeGreaterThan(0);
    // Tearing the channel down (CLOSED from removeChannel) is not a drop, and a new channel starts fresh.
    on = false;
    rerender();
    expect(result.current.realtime).toEqual({ status: null, everSubscribed: false, lastEventAt: 0 });
    on = true;
    rerender();
    expect(result.current.realtime).toEqual({ status: null, everSubscribed: false, lastEventAt: 0 });
  });

  it("act step sends the current step_seq and adopts the returned state", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson())],
      step_run_of_show_live: [rpcResult(true, null, stateJson({ step_seq: 4, current_row_id: "r2" }))],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    let res: Awaited<ReturnType<typeof result.current.act>> = null;
    await act(async () => {
      res = await result.current.act({ kind: "step", dir: "next" });
    });
    expect(f.rpcCalls.find((c) => c.fn === "step_run_of_show_live")?.args).toEqual({
      p_sheet: "s1",
      p_expected_seq: 3,
      p_dir: "next",
    });
    expect(res).toMatchObject({ ok: true });
    await waitFor(() => expect(result.current.live).toMatchObject({ stepSeq: 4, currentRowId: "r2" }));
  });

  it("a slow refetch that lands after a call's answer does not roll the cache back", async () => {
    let releaseSlow: (v: unknown) => void = () => {};
    const slow = new Promise((res) => {
      releaseSlow = res;
    });
    const f = makeClient({
      run_of_show_live_state: [
        rpcResult(true, null, stateJson({ updated_at: "2026-12-16T19:00:00Z" })),
        () => slow,
      ],
      step_run_of_show_live: [rpcResult(true, null, stateJson({ step_seq: 4, current_row_id: "r2", updated_at: "2026-12-16T19:00:05Z" }))],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live?.stepSeq).toBe(3));
    // A realtime event starts a refetch that the server answers late, with the pre-step state.
    act(() => f.subs[1].fire());
    await waitFor(() => expect(stateCalls(f.rpcCalls)).toBe(2));
    await act(async () => {
      await result.current.act({ kind: "step", dir: "next" });
    });
    await waitFor(() => expect(result.current.live?.stepSeq).toBe(4));
    await act(async () => {
      releaseSlow(rpcResult(true, null, stateJson({ step_seq: 3, updated_at: "2026-12-16T19:00:00Z" })));
      await slow;
    });
    await waitFor(() => expect(stateCalls(f.rpcCalls)).toBeGreaterThanOrEqual(2));
    expect(result.current.live).toMatchObject({ stepSeq: 4, currentRowId: "r2" });
  });

  it("sends the right RPC for every action", async () => {
    const ok = rpcResult(true, null, stateJson());
    const f = makeClient({
      run_of_show_live_state: [ok],
      start_run_of_show_live: [ok],
      pause_run_of_show_live: [ok],
      resume_run_of_show_live: [ok],
      end_run_of_show_live: [ok],
      take_over_run_of_show_live: [ok],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    await act(async () => {
      await result.current.act({ kind: "start", session: 2, keepTimes: false });
      await result.current.act({ kind: "pause" });
      await result.current.act({ kind: "resume" });
      await result.current.act({ kind: "takeOver" });
      await result.current.act({ kind: "end" });
    });
    const sent = f.rpcCalls.filter((c) => c.fn !== "run_of_show_live_state");
    expect(sent).toEqual([
      { fn: "start_run_of_show_live", args: { p_sheet: "s1", p_session: 2, p_keep_times: false } },
      { fn: "pause_run_of_show_live", args: { p_sheet: "s1", p_expected_seq: 3 } },
      { fn: "resume_run_of_show_live", args: { p_sheet: "s1", p_expected_seq: 3 } },
      { fn: "take_over_run_of_show_live", args: { p_sheet: "s1", p_expected_seq: 3 } },
      { fn: "end_run_of_show_live", args: { p_sheet: "s1", p_expected_seq: 3 } },
    ]);
  });

  it("a stale refusal replaces live without throwing or toasting", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson())],
      step_run_of_show_live: [rpcResult(false, "stale", stateJson({ step_seq: 5, current_row_id: "r3" }))],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    let res: Awaited<ReturnType<typeof result.current.act>> = null;
    await act(async () => {
      res = await result.current.act({ kind: "step", dir: "next" });
    });
    expect(res).toMatchObject({ ok: false, reason: "stale" });
    await waitFor(() => expect(result.current.live).toMatchObject({ stepSeq: 5, currentRowId: "r3" }));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a hard error toasts through the runOfShow error map and resolves null", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson())],
      pause_run_of_show_live: [{ data: null, error: { message: "run_of_show_forbidden", code: "42501" } }],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    let res: Awaited<ReturnType<typeof result.current.act>> = { ok: true } as never;
    await act(async () => {
      res = await result.current.act({ kind: "pause" });
    });
    expect(res).toBeNull();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(i18n.t("runOfShow:errors.forbidden"));
    await waitFor(() => expect(result.current.pending).toBe(false));
  });

  it("retries a busy step once after 300 ms with the same step_seq", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson())],
      step_run_of_show_live: [
        rpcResult(false, "busy", stateJson()),
        rpcResult(true, null, stateJson({ step_seq: 4, current_row_id: "r2" })),
      ],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    let res: Awaited<ReturnType<typeof result.current.act>> = null;
    const started = Date.now();
    await act(async () => {
      res = await result.current.act({ kind: "step", dir: "next" });
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(290);
    const steps = f.rpcCalls.filter((c) => c.fn === "step_run_of_show_live");
    expect(steps.map((c) => c.args.p_expected_seq)).toEqual([3, 3]);
    expect(res).toMatchObject({ ok: true });
    await waitFor(() => expect(result.current.live?.currentRowId).toBe("r2"));
  });

  it("does not retry a busy step when step_seq moved meanwhile", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson())],
      step_run_of_show_live: [rpcResult(false, "busy", stateJson({ step_seq: 4, current_row_id: "r2" }))],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    let res: Awaited<ReturnType<typeof result.current.act>> = null;
    await act(async () => {
      res = await result.current.act({ kind: "step", dir: "next" });
    });
    expect(f.rpcCalls.filter((c) => c.fn === "step_run_of_show_live")).toHaveLength(1);
    expect(res).toMatchObject({ ok: false, reason: "busy" });
    await waitFor(() => expect(result.current.live?.stepSeq).toBe(4));
  });

  it("retries a busy start once", async () => {
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson({ state: "idle", run_id: null, step_seq: 0 }))],
      start_run_of_show_live: [
        rpcResult(false, "busy", stateJson({ state: "idle", run_id: null, step_seq: 0 })),
        rpcResult(true, null, stateJson({ step_seq: 1 })),
      ],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    await act(async () => {
      await result.current.act({ kind: "start", session: null, keepTimes: true });
    });
    expect(f.rpcCalls.filter((c) => c.fn === "start_run_of_show_live")).toHaveLength(2);
    await waitFor(() => expect(result.current.live?.state).toBe("live"));
  });

  it("reports a failed state read as isError with no live state", async () => {
    const f = makeClient({ run_of_show_live_state: [{ data: null, error: { message: "boom" } }] });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.live).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it("is never isError while disabled", () => {
    const f = makeClient({ run_of_show_live_state: [{ data: null, error: { message: "boom" } }] });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", false, f.client));
    expect(result.current.isError).toBe(false);
  });

  it("reads an abandoned run (no activity for 12 hours) as ended", async () => {
    const old = new Date(Date.now() - 13 * 3600 * 1000).toISOString();
    const f = makeClient({
      run_of_show_live_state: [rpcResult(true, null, stateJson({ last_activity_at: old }))],
    });
    const { result } = renderHookWithProviders(() => useRunOfShowLive("s1", true, f.client));
    await waitFor(() => expect(result.current.live).not.toBeNull());
    expect(result.current.live).toMatchObject({ state: "ended", currentRowId: null, endedAt: old, stepSeq: 3 });
  });
});

describe("useServerNow", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is the local clock plus the offset, ticking every 250 ms by default", () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-16T19:00:00.000Z"));
    const { result } = renderHook(() => useServerNow(90_000));
    expect(result.current).toBe(Date.parse("2026-12-16T19:01:30.000Z"));
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current).toBe(Date.parse("2026-12-16T19:01:30.250Z"));
  });
});
