import { describe, expect, it } from "vitest";
import {
  DEFAULT_FORMAT, coerceFormat, formatClock, intlLocale, numericDate, numericDateKey, parseClockInput, resolveFormat,
} from "./formats";

const US = { dateOrder: "mdy", clock: "h12" } as const;
const ISO = { dateOrder: "ymd", clock: "h23" } as const;

describe("numericDate", () => {
  it("writes each date order", () => {
    expect(numericDate(2026, 12, 30, "en", DEFAULT_FORMAT)).toBe("30/12/2026");
    expect(numericDate(2026, 12, 30, "en", US)).toBe("12/30/2026");
    expect(numericDate(2026, 12, 30, "en", ISO)).toBe("2026-12-30");
  });
  it("uses dots for German day first only", () => {
    expect(numericDate(2026, 1, 5, "de", DEFAULT_FORMAT)).toBe("05.01.2026");
    expect(numericDate(2026, 1, 5, "de", US)).toBe("01/05/2026");
  });
  it("reads a date key and ignores a time", () => {
    expect(numericDateKey("2026-12-30T10:00:00Z", "en", US)).toBe("12/30/2026");
    expect(numericDateKey("not a date", "en", US)).toBe("not a date");
  });
});

describe("formatClock", () => {
  it("keeps 24 hour times as they are", () => {
    expect(formatClock("19:30", DEFAULT_FORMAT)).toBe("19:30");
    expect(formatClock("07:05:00", DEFAULT_FORMAT)).toBe("07:05");
  });
  it("writes 12 hour times with AM and PM", () => {
    expect(formatClock("19:30", US)).toBe("7:30 PM");
    expect(formatClock("00:15", US)).toBe("12:15 AM");
    expect(formatClock("12:00:00", US)).toBe("12:00 PM");
    expect(formatClock("09:00", US)).toBe("9:00 AM");
  });
  it("keeps seconds only when asked", () => {
    expect(formatClock("19:30:05", US, true)).toBe("7:30:05 PM");
    expect(formatClock("19:30:05", DEFAULT_FORMAT, true)).toBe("19:30:05");
  });
  it("leaves anything else alone", () => {
    expect(formatClock("TBC", US)).toBe("TBC");
  });
});

describe("workspace and personal format", () => {
  it("falls back to day first, 24 hour", () => {
    expect(coerceFormat(null)).toEqual(DEFAULT_FORMAT);
    expect(coerceFormat({ date_order: "xyz", clock: 12 })).toEqual(DEFAULT_FORMAT);
    expect(coerceFormat({ date_order: "mdy", clock: "h12" })).toEqual(US);
  });
  it("lets each personal choice override the workspace", () => {
    expect(resolveFormat(DEFAULT_FORMAT, { clock: "h12", date_order: null })).toEqual({ dateOrder: "dmy", clock: "h12" });
    expect(resolveFormat(US, null)).toEqual(US);
  });
  it("picks the Intl locale for written dates", () => {
    expect(intlLocale("en", US)).toBe("en-US");
    expect(intlLocale("en", DEFAULT_FORMAT)).toBe("en-GB");
    expect(intlLocale("de", US)).toBe("de-DE");
  });
});

describe("parseClockInput", () => {
  it.each([
    ["19:30", "19:30"], ["1930", "19:30"], ["19.30", "19:30"], ["7:30 pm", "19:30"], ["7pm", "19:00"],
    ["7:30PM", "19:30"], ["12 am", "00:00"], ["12:15 p.m.", "12:15"], ["9", "09:00"], ["  08:05 ", "08:05"],
  ])("reads %s", (input, out) => expect(parseClockInput(input)).toBe(out));
  it.each(["", "25:00", "13 pm", "7:75", "abc", "0 am"])("rejects %s", (input) => expect(parseClockInput(input)).toBeNull());
});
