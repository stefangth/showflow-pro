import type { LiveRow, RunOfShowLiveState } from "@/lib/runOfShow/live";

/** 20:03:16 in Berlin (CET, UTC+1) on the show day. */
export const NOW = Date.parse("2026-12-16T19:03:16Z");
export const iso = (secondsBeforeNow: number) => new Date(NOW - secondsBeforeNow * 1000).toISOString();

export const ROWS: LiveRow[] = [
  { id: "doors", kind: "item", timed: true, durationSeconds: 600, title: "Doors" },
  { id: "duet", kind: "item", timed: true, durationSeconds: 270, title: "Aerial duet" },
  { id: "act1", kind: "section", timed: true, durationSeconds: null, title: "Act one" },
  { id: "main", kind: "item", timed: true, durationSeconds: 2700, title: "Act one main block" },
  { id: "loose", kind: "item", timed: false, durationSeconds: 300, title: "Loose end" },
  { id: "finale", kind: "item", timed: true, durationSeconds: 3350, title: "Finale" },
];

/** Live on "Aerial duet" for 2:16 of 4:30; 120 planned minutes from 19:45 Berlin end at 21:45. */
export const LIVE: RunOfShowLiveState = {
  sheetId: "sheet-1",
  state: "live",
  currentRowId: "duet",
  currentStartedAt: iso(136),
  pausedAt: null,
  pausedSeconds: 0,
  showStartedAt: iso(1100),
  plannedStartAt: "2026-12-16T18:45:00Z",
  endedAt: null,
  callerUserId: null,
  stepSeq: 0,
  keepTimes: false,
  runId: null,
  session: 1,
  updatedAt: iso(136),
  lastActivityAt: iso(136),
  callerName: null,
};

/** 21:45:00 Berlin. */
export const PLANNED_END = Date.parse("2026-12-16T20:45:00Z");
