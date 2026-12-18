import { describe, expect, it } from "vitest";
import { formatDateDMY, formatIsoDateTimeUTC, formatSessionTime, weekdayOf } from "./render";

// weekdayOf is the only locale-dependent date formatter in the renderer (money
// grouping is covered by money.test.ts). It must localize the weekday name while
// staying deterministic (UTC-pinned).
describe("weekdayOf locale", () => {
  const DATE = "2026-05-04"; // an arbitrary fixed calendar date

  it("localizes the weekday name to the requested locale", () => {
    const expectedEn = new Date(`${DATE}T00:00:00Z`).toLocaleDateString("en-GB", {
      weekday: "long",
      timeZone: "UTC",
    });
    const expectedDe = new Date(`${DATE}T00:00:00Z`).toLocaleDateString("de-DE", {
      weekday: "long",
      timeZone: "UTC",
    });
    expect(weekdayOf(DATE, "en")).toBe(expectedEn);
    expect(weekdayOf(DATE, "de")).toBe(expectedDe);
    expect(weekdayOf(DATE, "de")).not.toBe(weekdayOf(DATE, "en"));
  });

  it("defaults to English when no locale is given (byte-identical to before)", () => {
    expect(weekdayOf(DATE)).toBe(weekdayOf(DATE, "en"));
  });

  it("returns empty string for a malformed date, in either locale", () => {
    expect(weekdayOf("not-a-date", "de")).toBe("");
    expect(weekdayOf("", "en")).toBe("");
  });
});

describe("hire order dates in the workspace format", () => {
  it("keeps dd/MM/yyyy and 24 hour when no format is passed", () => {
    expect(formatDateDMY("2026-12-30")).toBe("30/12/2026");
    expect(formatDateDMY("2026-12-30", undefined, "de")).toBe("30/12/2026");
    expect(formatIsoDateTimeUTC("2026-12-30T19:05:00Z")).toBe("30/12/2026 19:05");
    expect(formatSessionTime("19:30")).toBe("19:30");
  });

  it("follows the date order, with dots for German day first", () => {
    expect(formatDateDMY("2026-12-30", { dateOrder: "mdy", clock: "h12" })).toBe("12/30/2026");
    expect(formatDateDMY("2026-12-30", { dateOrder: "ymd", clock: "h23" })).toBe("2026-12-30");
    expect(formatDateDMY("2026-12-30", { dateOrder: "dmy", clock: "h23" }, "de")).toBe("30.12.2026");
  });

  it("prints 12 hour times when the workspace uses them", () => {
    const us = { dateOrder: "mdy", clock: "h12" } as const;
    expect(formatIsoDateTimeUTC("2026-12-30T19:05:00Z", us)).toBe("12/30/2026 7:05 PM");
    expect(formatSessionTime("19:30", us)).toBe("7:30 PM");
    expect(formatSessionTime("00:15:00", us)).toBe("12:15 AM");
    expect(formatSessionTime("doors", us)).toBe("doors");
  });
});
