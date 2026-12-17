import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { toast } from "sonner";
import "@/i18n";
import type { LiveRpcResult } from "@/data/runOfShowLive";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";
import { useStaleStepToast } from "./useStaleStepToast";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const TITLES: Record<string, string> = {
  duet: "Aerial duet",
  main: "Act one main block",
};
const titleFor = (id: string) => TITLES[id] ?? null;

const before: RunOfShowLiveState = {
  sheetId: "sheet-1",
  state: "live",
  currentRowId: "duet",
  currentStartedAt: "2026-12-16T19:00:00Z",
  pausedAt: null,
  pausedSeconds: 0,
  showStartedAt: "2026-12-16T18:45:00Z",
  plannedStartAt: "2026-12-16T18:45:00Z",
  endedAt: null,
  callerUserId: "u-me",
  stepSeq: 4,
  keepTimes: true,
  runId: "run-1",
  session: 1,
  updatedAt: "2026-12-16T19:00:00Z",
  lastActivityAt: "2026-12-16T19:00:00Z",
  callerName: "Me",
};

const result = (
  over: Partial<RunOfShowLiveState>,
  reason: LiveRpcResult["reason"] = "stale",
): LiveRpcResult => ({
  ok: false,
  reason,
  state: { ...before, stepSeq: 5, ...over },
  serverNow: "2026-12-16T19:02:00Z",
});

function setup(me: string | null = "u-me") {
  const { result: hook } = renderHook(() => useStaleStepToast(me, titleFor));
  return hook.current;
}

describe("useStaleStepToast", () => {
  beforeEach(() => vi.clearAllMocks());

  it("another caller's step shows the toast with an Undo that step action", () => {
    const undo = vi.fn();
    const show = setup();
    show(
      before,
      result({ currentRowId: "main", callerUserId: "u-anna", callerName: "Anna" }),
      undo,
    );
    expect(toast.info).toHaveBeenCalledTimes(1);
    const [message, opts] = vi.mocked(toast.info).mock.calls[0] as unknown as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(message).toBe(
      "Anna moved to Act one main block a moment before you. Your press was not counted.",
    );
    expect(opts.action.label).toBe("Undo that step");
    expect(undo).not.toHaveBeenCalled();
    opts.action.onClick();
    expect(undo).toHaveBeenCalledTimes(1);
  });

  it("names Someone when the new caller has no name", () => {
    const show = setup();
    show(
      before,
      result({ currentRowId: "main", callerUserId: "u-anna", callerName: null }),
      vi.fn(),
    );
    expect(vi.mocked(toast.info).mock.calls[0][0]).toBe(
      "Someone moved to Act one main block a moment before you. Your press was not counted.",
    );
  });

  it("a stale result from my own second device shows nothing", () => {
    const show = setup();
    show(before, result({ currentRowId: "main", callerUserId: "u-me" }), vi.fn());
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("a stale result from another user's pause shows nothing", () => {
    const show = setup();
    show(
      before,
      result({ state: "paused", callerUserId: "u-anna", callerName: "Anna" }),
      vi.fn(),
    );
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("not_caller and accepted results show nothing", () => {
    const show = setup();
    const moved = { currentRowId: "main", callerUserId: "u-anna", callerName: "Anna" };
    show(before, result(moved, "not_caller"), vi.fn());
    show(before, { ...result(moved, null), ok: true }, vi.fn());
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });
});
