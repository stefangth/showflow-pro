import { describe, expect, it } from "vitest";
import { setViewerFormat } from "./dates";
import { sessionsInZone } from "./zoneDisplay";

describe("sessionsInZone", () => {
  it("shows a late London show on the next Berlin day with its weekday", () => {
    // 2026-12-16 is a Wednesday; 23:30 London is 00:30 Thursday in Berlin.
    expect(sessionsInZone("2026-12-16", ["19:30:00", "23:30:00"], "Europe/London", "Europe/Berlin")).toBe("20:30 / 00:30 Thu");
  });

  it("keeps the times when both zones agree", () => {
    expect(sessionsInZone("2026-07-01", ["14:00", "19:30"], "Europe/Vienna", "Europe/Berlin")).toBe("14:00 / 19:30");
  });

  it("names the previous day for a zone behind the venue", () => {
    expect(sessionsInZone("2026-12-17", ["01:00"], "Europe/Berlin", "America/New_York")).toBe("19:00 Wed");
  });

  it("writes the times in the viewer's 12 hour clock", () => {
    setViewerFormat({ dateOrder: "mdy", clock: "h12" });
    try {
      expect(sessionsInZone("2026-12-16", ["19:30:00", "23:30:00"], "Europe/London", "Europe/Berlin")).toBe("8:30 PM / 12:30 AM Thu");
    } finally {
      setViewerFormat(null);
    }
  });
});
