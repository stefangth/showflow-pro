import { describe, it, expect } from "vitest";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import { fetchRunOfShowFollowState } from "./runOfShowFollow";

const LIVE_JSON = {
  sheet_id: "s1",
  state: "paused",
  current_row_id: "r2",
  current_started_at: "2026-12-16T19:40:00+00:00",
  paused_at: "2026-12-16T19:45:00+00:00",
  paused_seconds: 12,
  show_started_at: "2026-12-16T19:30:00+00:00",
  planned_start_at: "2026-12-16T19:30:00+00:00",
  ended_at: null,
  session: 1,
  last_activity_at: "2026-12-16T19:45:00+00:00",
  updated_at: "2026-12-16T19:45:00+00:00",
};

describe("fetchRunOfShowFollowState", () => {
  it("calls run_of_show_follow_state with p_sheet and maps to the live state with no caller", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_follow_state": { data: { state: LIVE_JSON, server_now: "2026-12-16T19:46:00+00:00" }, error: null },
    });
    const res = await fetchRunOfShowFollowState(asSupabase(fake), "s1");
    expect(fake.calls).toEqual([{ table: "rpc:run_of_show_follow_state", method: "rpc", args: [{ p_sheet: "s1" }] }]);
    expect(res).toEqual({
      serverNow: "2026-12-16T19:46:00+00:00",
      state: {
        sheetId: "s1",
        state: "paused",
        currentRowId: "r2",
        currentStartedAt: "2026-12-16T19:40:00+00:00",
        pausedAt: "2026-12-16T19:45:00+00:00",
        pausedSeconds: 12,
        showStartedAt: "2026-12-16T19:30:00+00:00",
        plannedStartAt: "2026-12-16T19:30:00+00:00",
        endedAt: null,
        callerUserId: null,
        stepSeq: 0,
        keepTimes: false,
        runId: null,
        session: 1,
        lastActivityAt: "2026-12-16T19:45:00+00:00",
        updatedAt: "2026-12-16T19:45:00+00:00",
        callerName: null,
      },
    });
  });

  it("reads a never-live sheet (null updated_at, last_activity_at, session) as idle", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_follow_state": {
        data: {
          state: {
            sheet_id: "s1",
            state: "idle",
            current_row_id: null,
            current_started_at: null,
            paused_at: null,
            paused_seconds: 0,
            show_started_at: null,
            planned_start_at: null,
            ended_at: null,
            session: null,
            last_activity_at: null,
            updated_at: null,
          },
          server_now: "2026-12-16T19:46:00+00:00",
        },
        error: null,
      },
    });
    const res = await fetchRunOfShowFollowState(asSupabase(fake), "s1");
    expect(res.state).toMatchObject({ state: "idle", session: null, updatedAt: null, lastActivityAt: null, pausedSeconds: 0 });
  });

  it("ignores caller, run and step keys even if the server ever sent them", async () => {
    const fake = createFakeSupabase({
      "rpc:run_of_show_follow_state": {
        data: {
          state: { ...LIVE_JSON, caller_user_id: "u1", caller_name: "Ada", run_id: "run1", step_seq: 9, keep_times: true },
          server_now: "2026-12-16T19:46:00+00:00",
        },
        error: null,
      },
    });
    const { state } = await fetchRunOfShowFollowState(asSupabase(fake), "s1");
    expect(state).toMatchObject({ callerUserId: null, callerName: null, runId: null, stepSeq: 0, keepTimes: false });
  });

  it("throws the RPC error", async () => {
    const error = new Error("run_of_show_forbidden");
    const fake = createFakeSupabase({ "rpc:run_of_show_follow_state": { data: null, error } });
    await expect(fetchRunOfShowFollowState(asSupabase(fake), "s1")).rejects.toBe(error);
  });
});
