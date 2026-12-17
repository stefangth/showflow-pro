import { describe, expect, it } from "vitest";
import { followRowProps, followTiming } from "./followTiming";
import { LIVE, NOW, PLANNED_END, ROWS } from "./fixtures";

describe("followTiming", () => {
  it("reads the countdown, projected end, pace and progress while live", () => {
    const t = followTiming(LIVE, ROWS, NOW, PLANNED_END);
    expect(t.current?.id).toBe("duet");
    expect(t.remaining).toBe(134);
    expect(t.projectedEnd).toBe(PLANNED_END + 80_000);
    expect(t.pace).toEqual({ state: "behind", seconds: 80 });
    expect(t.progress).toBeCloseTo(136 / 270);
  });

  it("has no timing when the current start is withheld (Decision 11)", () => {
    const t = followTiming({ ...LIVE, currentStartedAt: null, plannedStartAt: null }, ROWS, NOW, null);
    expect(t.current?.id).toBe("duet");
    expect(t).toMatchObject({ remaining: null, projectedEnd: null, pace: null, progress: 0 });
  });

  it("has no current row when the current row is not in the rows", () => {
    const t = followTiming({ ...LIVE, currentRowId: "gone" }, ROWS, NOW, PLANNED_END);
    expect(t).toMatchObject({ current: null, remaining: null, projectedEnd: null, pace: null, progress: 0 });
  });

  it("has nothing once ended", () => {
    const t = followTiming({ ...LIVE, state: "ended", endedAt: new Date(NOW).toISOString() }, ROWS, NOW, PLANNED_END);
    expect(t).toMatchObject({ current: null, remaining: null, pace: null });
  });

  it("caps progress at the full row when over time", () => {
    expect(followTiming(LIVE, ROWS, NOW + 600_000, PLANNED_END).progress).toBe(1);
  });
});

describe("followRowProps", () => {
  it("marks earlier callable rows done and the current row current", () => {
    const p = followRowProps(LIVE, ROWS, NOW);
    expect(p.statuses.get("doors")).toBe("done");
    expect(p.statuses.get("duet")).toBe("current");
    expect(p.statuses.get("act1")).toBe("passive");
    expect(p.currentRemaining).toBe(134);
    expect(p.progress).toBeCloseTo(136 / 270);
  });
});
