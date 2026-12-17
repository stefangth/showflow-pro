import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import {
  endRunOfShowLive,
  fetchRunOfShowLiveLog,
  fetchRunOfShowLiveState,
  fetchRunOfShowRunLog,
  RUN_LOG_FETCH_LIMIT,
  RUN_LOG_PAGE_SIZE,
  pauseRunOfShowLive,
  resumeRunOfShowLive,
  setRunOfShowLiveNotesColumn,
  startRunOfShowLive,
  stepRunOfShowLive,
  takeOverRunOfShowLive,
} from "./runOfShowLive";

const STATE_JSON = {
  sheet_id: "s1",
  org_id: "o1",
  state: "live",
  current_row_id: "r1",
  current_started_at: "2026-12-16T19:30:00+00:00",
  paused_at: null,
  paused_seconds: 4,
  show_started_at: "2026-12-16T19:30:00+00:00",
  planned_start_at: "2026-12-16T18:30:00+00:00",
  ended_at: null,
  caller_user_id: "u1",
  step_seq: 3,
  keep_times: false,
  run_id: "run1",
  session: 2,
  last_activity_at: "2026-12-16T19:30:00+00:00",
  updated_at: "2026-12-16T19:30:01+00:00",
  caller_name: "Ada Admin",
};

const STATE = {
  sheetId: "s1",
  state: "live",
  currentRowId: "r1",
  currentStartedAt: "2026-12-16T19:30:00+00:00",
  pausedAt: null,
  pausedSeconds: 4,
  showStartedAt: "2026-12-16T19:30:00+00:00",
  plannedStartAt: "2026-12-16T18:30:00+00:00",
  endedAt: null,
  callerUserId: "u1",
  stepSeq: 3,
  keepTimes: false,
  runId: "run1",
  session: 2,
  lastActivityAt: "2026-12-16T19:30:00+00:00",
  updatedAt: "2026-12-16T19:30:01+00:00",
  callerName: "Ada Admin",
};

const SERVER_NOW = "2026-12-16T19:31:00.123+00:00";

function result(ok: boolean, reason: string | null) {
  return { data: { ok, reason, state: STATE_JSON, server_now: SERVER_NOW }, error: null };
}

describe("fetchRunOfShowLiveState", () => {
  it("calls run_of_show_live_state and maps the jsonb to camelCase", async () => {
    const fake = createFakeSupabase({ "rpc:run_of_show_live_state": result(true, null) });
    const res = await fetchRunOfShowLiveState(asSupabase(fake), "s1");
    expect(fake.calls).toEqual([{ table: "rpc:run_of_show_live_state", method: "rpc", args: [{ p_sheet: "s1" }] }]);
    expect(res).toEqual({ ok: true, reason: null, state: STATE, serverNow: SERVER_NOW });
  });

  it("maps the idle default (no live row yet)", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_live_state": {
        data: {
          ok: true,
          reason: null,
          server_now: SERVER_NOW,
          state: {
            sheet_id: "s1", org_id: "o1", state: "idle", current_row_id: null, current_started_at: null,
            paused_at: null, paused_seconds: 0, show_started_at: null, planned_start_at: null, ended_at: null,
            caller_user_id: null, step_seq: 0, keep_times: true, run_id: null, session: null,
            last_activity_at: null, updated_at: null, caller_name: null,
          },
        },
        error: null,
      },
    });
    const res = await fetchRunOfShowLiveState(asSupabase(fake), "s1");
    expect(res.state).toMatchObject({ state: "idle", stepSeq: 0, session: null, keepTimes: true, runId: null });
  });

  it("rethrows an RPC error", async () => {
    const error = { message: "run_of_show_forbidden", code: "42501" };
    const fake = createFakeSupabase({ "rpc:run_of_show_live_state": { data: null, error } });
    await expect(fetchRunOfShowLiveState(asSupabase(fake), "s1")).rejects.toBe(error);
  });
});

describe("the live calls", () => {
  it("start sends session and keep times", async () => {
    const fake = createFakeSupabase({ "rpc:start_run_of_show_live": result(true, null) });
    const res = await startRunOfShowLive(asSupabase(fake), { sheetId: "s1", session: 2, keepTimes: false });
    expect(fake.calls[0].args).toEqual([{ p_sheet: "s1", p_session: 2, p_keep_times: false }]);
    expect(res.state).toEqual(STATE);
  });

  it("step sends the expected seq and direction", async () => {
    const fake = createFakeSupabase({ "rpc:step_run_of_show_live": result(true, null) });
    await stepRunOfShowLive(asSupabase(fake), { sheetId: "s1", expectedSeq: 3, dir: "back" });
    expect(fake.calls[0]).toEqual({
      table: "rpc:step_run_of_show_live",
      method: "rpc",
      args: [{ p_sheet: "s1", p_expected_seq: 3, p_dir: "back" }],
    });
  });

  it.each([
    ["pause_run_of_show_live", pauseRunOfShowLive],
    ["resume_run_of_show_live", resumeRunOfShowLive],
    ["end_run_of_show_live", endRunOfShowLive],
    ["take_over_run_of_show_live", takeOverRunOfShowLive],
  ] as const)("%s sends the sheet and the expected seq", async (rpc, fn) => {
    const fake = createFakeSupabase({ [`rpc:${rpc}`]: result(true, null) });
    const res = await fn(asSupabase(fake), { sheetId: "s1", expectedSeq: 7 });
    expect(fake.calls[0]).toEqual({ table: `rpc:${rpc}`, method: "rpc", args: [{ p_sheet: "s1", p_expected_seq: 7 }] });
    expect(res.ok).toBe(true);
  });

  it("returns an ok false refusal with the current state instead of throwing", async () => {
    const fake = createFakeSupabase({ "rpc:step_run_of_show_live": result(false, "stale") });
    const res = await stepRunOfShowLive(asSupabase(fake), { sheetId: "s1", expectedSeq: 2, dir: "next" });
    expect(res).toEqual({ ok: false, reason: "stale", state: STATE, serverNow: SERVER_NOW });
  });

  it("rethrows a hard error from a call", async () => {
    const error = { message: "run_of_show_forbidden", code: "42501" };
    const fake = createFakeSupabase({ "rpc:pause_run_of_show_live": { data: null, error } });
    await expect(pauseRunOfShowLive(asSupabase(fake), { sheetId: "s1", expectedSeq: 1 })).rejects.toBe(error);
  });
});

describe("fetchRunOfShowLiveLog", () => {
  it("reads the run's log rows in play order and maps them", async () => {
    const fake = createFakeSupabase({
      run_of_show_live_log: {
        data: [
          { row_id: "r1", started_at: "2026-12-16T19:30:00+00:00", ended_at: "2026-12-16T19:35:00+00:00", paused_seconds: 3 },
          { row_id: null, started_at: "2026-12-16T19:35:00+00:00", ended_at: null, paused_seconds: 0 },
        ],
      },
    });
    const log = await fetchRunOfShowLiveLog(asSupabase(fake), { sheetId: "s1", runId: "run1" });
    expect(log).toEqual([
      { rowId: "r1", startedAt: "2026-12-16T19:30:00+00:00", endedAt: "2026-12-16T19:35:00+00:00", pausedSeconds: 3 },
      { rowId: null, startedAt: "2026-12-16T19:35:00+00:00", endedAt: null, pausedSeconds: 0 },
    ]);
    const log_calls = fake.calls.filter((c) => c.table === "run_of_show_live_log");
    expect(log_calls).toContainEqual({ table: "run_of_show_live_log", method: "eq", args: ["sheet_id", "s1"] });
    expect(log_calls).toContainEqual({ table: "run_of_show_live_log", method: "eq", args: ["run_id", "run1"] });
    expect(log_calls).toContainEqual({ table: "run_of_show_live_log", method: "order", args: ["started_at", { ascending: true }] });
  });

  it("rethrows a read error", async () => {
    const error = new Error("boom");
    const fake = createFakeSupabase({ run_of_show_live_log: { error } });
    await expect(fetchRunOfShowLiveLog(asSupabase(fake), { sheetId: "s1", runId: "run1" })).rejects.toBe(error);
  });
});

describe("setRunOfShowLiveNotesColumn", () => {
  it("sends the key, or null to clear it", async () => {
    const fake = createFakeSupabase();
    await setRunOfShowLiveNotesColumn(asSupabase(fake), { sheetId: "s1", key: "sound" });
    await setRunOfShowLiveNotesColumn(asSupabase(fake), { sheetId: "s1", key: null });
    expect(fake.calls.map((c) => c.args)).toEqual([[{ p_sheet: "s1", p_key: "sound" }], [{ p_sheet: "s1", p_key: null }]]);
    expect(fake.calls[0].table).toBe("rpc:set_run_of_show_live_notes_column");
  });

  it("rethrows an RPC error", async () => {
    const error = { message: "run_of_show_unknown_column", code: "22023" };
    const fake = createFakeSupabase({ "rpc:set_run_of_show_live_notes_column": { data: null, error } });
    await expect(setRunOfShowLiveNotesColumn(asSupabase(fake), { sheetId: "s1", key: "x" })).rejects.toBe(error);
  });
});

describe("fetchRunOfShowRunLog", () => {
  const ROW = {
    run_id: "run1",
    row_id: "r1",
    title: "Opening",
    planned_seconds: 300,
    started_at: "2026-12-19T18:30:00+00:00",
    ended_at: "2026-12-19T18:36:00+00:00",
    paused_seconds: 12,
  };

  it("reads every run of the sheet newest first under the cap, returned in start order, mapped to camelCase", async () => {
    const fake = createFakeSupabase({
      run_of_show_live_log: { data: [{ ...ROW, row_id: null, ended_at: null }, ROW], error: null },
    });
    const res = await fetchRunOfShowRunLog(asSupabase(fake), "s1");
    expect(fake.calls.filter((c) => c.table === "run_of_show_live_log")).toEqual([
      { table: "run_of_show_live_log", method: "from", args: [] },
      { table: "run_of_show_live_log", method: "select", args: ["run_id, row_id, title, planned_seconds, started_at, ended_at, paused_seconds"] },
      { table: "run_of_show_live_log", method: "eq", args: ["sheet_id", "s1"] },
      { table: "run_of_show_live_log", method: "order", args: ["started_at", { ascending: false }] },
      { table: "run_of_show_live_log", method: "order", args: ["id", { ascending: false }] },
      { table: "run_of_show_live_log", method: "range", args: [0, RUN_LOG_PAGE_SIZE - 1] },
    ]);
    expect(RUN_LOG_FETCH_LIMIT).toBe(5000);
    expect(RUN_LOG_PAGE_SIZE).toBe(1000);
    expect(res).toEqual([
      {
        runId: "run1", rowId: "r1", title: "Opening", plannedSeconds: 300,
        startedAt: "2026-12-19T18:30:00+00:00", endedAt: "2026-12-19T18:36:00+00:00", pausedSeconds: 12,
      },
      {
        runId: "run1", rowId: null, title: "Opening", plannedSeconds: 300,
        startedAt: "2026-12-19T18:30:00+00:00", endedAt: null, pausedSeconds: 12,
      },
    ]);
  });

  it("reads full pages until the cap and drops the oldest run there, since its first plays may be cut off", async () => {
    // The fake returns the same full page for every range, like a log longer than the cap.
    const page = Array.from({ length: RUN_LOG_PAGE_SIZE }, (_, i) => ({
      ...ROW,
      run_id: i < RUN_LOG_PAGE_SIZE - 2 ? "newer" : "oldest",
      started_at: new Date(Date.UTC(2026, 11, 19, 18) - i * 1000).toISOString(),
    }));
    const fake = createFakeSupabase({ run_of_show_live_log: { data: page, error: null } });
    const res = await fetchRunOfShowRunLog(asSupabase(fake), "s1");
    const ranges = fake.calls.filter((c) => c.table === "run_of_show_live_log" && c.method === "range").map((c) => c.args);
    expect(ranges).toEqual([[0, 999], [1000, 1999], [2000, 2999], [3000, 3999], [4000, 4999]]);
    expect(res.length).toBeGreaterThan(0);
    expect(res.every((e) => e.runId === "newer")).toBe(true);
  });

  it("keeps every run when the log is under the cap", async () => {
    const fake = createFakeSupabase({
      run_of_show_live_log: { data: [ROW, { ...ROW, run_id: "run0", started_at: "2026-12-18T18:30:00+00:00" }], error: null },
    });
    const res = await fetchRunOfShowRunLog(asSupabase(fake), "s1");
    expect(fake.calls.filter((c) => c.method === "range")).toHaveLength(1);
    expect(res.map((e) => e.runId)).toEqual(["run0", "run1"]);
  });

  it("rethrows an error", async () => {
    const err = { message: "denied" };
    const fake = createFakeSupabase({ run_of_show_live_log: { data: null, error: err } });
    await expect(fetchRunOfShowRunLog(asSupabase(fake), "s1")).rejects.toBe(err);
  });
});
