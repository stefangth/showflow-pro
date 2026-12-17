import { describe, it, expect } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { asSupabase } from "@/test/castHelpers";
import { liveLogPrefix } from "./useRunOfShowLive";
import { runOfShowActualsKey, runOfShowActualsLatestKey, useRunOfShowActuals } from "./useRunOfShowActuals";

const STATE_JSON = {
  sheet_id: "s1", org_id: "o1", state: "idle", current_row_id: null, current_started_at: null,
  paused_at: null, paused_seconds: 0, show_started_at: null, planned_start_at: "2026-12-19T18:30:00+00:00",
  ended_at: null, caller_user_id: null, step_seq: 4, keep_times: true, run_id: "run1", session: 1,
  last_activity_at: null, updated_at: null, caller_name: "Ada Admin",
};

const LOG = [
  { run_id: "run1", row_id: "r1", title: "Opening", planned_seconds: 300,
    started_at: "2026-12-19T18:30:00+00:00", ended_at: "2026-12-19T18:36:00+00:00", paused_seconds: 0 },
];

function fake() {
  return createFakeSupabase({
    run_of_show_live_log: { data: LOG, error: null },
    "rpc:run_of_show_live_state": {
      data: { ok: true, reason: null, state: STATE_JSON, server_now: "2026-12-19T19:00:00+00:00" },
      error: null,
    },
  });
}

const CTX = { showDate: "2026-12-19", zone: "Europe/Berlin" };

describe("useRunOfShowActuals", () => {
  it("groups the log into runs and exposes the latest live state", async () => {
    const f = fake();
    const { result } = renderHookWithProviders(() =>
      useRunOfShowActuals({ sheetId: "s1", enabled: true, running: false, ...CTX }, asSupabase(f)),
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.runs).toHaveLength(1);
    expect(result.current.runs[0]).toMatchObject({ runId: "run1", kind: "show" });
    expect(result.current.latest?.runId).toBe("run1");
    expect(result.current.latest?.callerName).toBe("Ada Admin");
    expect(result.current.isError).toBe(false);
  });

  it("makes no query at all when disabled or without a sheet", async () => {
    const f = fake();
    renderHookWithProviders(() => useRunOfShowActuals({ sheetId: "s1", enabled: false, running: false, ...CTX }, asSupabase(f)));
    renderHookWithProviders(() => useRunOfShowActuals({ sheetId: null, enabled: true, running: false, ...CTX }, asSupabase(f)));
    await new Promise((r) => setTimeout(r, 30));
    expect(f.calls).toEqual([]);
  });

  it("makes no query while the sheet is live or paused, and queries once it is not", async () => {
    const f = fake();
    let running = true;
    const { result, rerender } = renderHookWithProviders(() =>
      useRunOfShowActuals({ sheetId: "s1", enabled: true, running, ...CTX }, asSupabase(f)),
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(f.calls).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    running = false;
    rerender();
    await waitFor(() => expect(result.current.runs).toHaveLength(1));
    expect(f.calls.length).toBeGreaterThan(0);
  });

  it("reports an error when the log read fails", async () => {
    const f = createFakeSupabase({
      run_of_show_live_log: { data: null, error: { message: "denied" } },
      "rpc:run_of_show_live_state": { data: { ok: true, reason: null, state: STATE_JSON, server_now: "x" }, error: null },
    });
    const { result } = renderHookWithProviders(() =>
      useRunOfShowActuals({ sheetId: "s1", enabled: true, running: false, ...CTX }, asSupabase(f)),
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.runs).toEqual([]);
  });

  it("keys the log query inside B1's live-log prefix so realtime invalidation reaches it", () => {
    const key = runOfShowActualsKey("s1");
    expect(key).toEqual(["run-of-show", "live-log", "s1", "all"]);
    expect(key.slice(0, 3)).toEqual([...liveLogPrefix("s1")]);
    expect(runOfShowActualsLatestKey("s1").slice(0, 3)).toEqual([...liveLogPrefix("s1")]);
  });
});
