import { describe, expect, it } from "vitest";
import {
  clockIn, convertWallClock, dateKeyIn, endOfDayIn, hourIn, isTimeZone, safeZone,
  wallClockToInstant, zoneCity, zoneForCityName, zoneForDate, zoneOffsetLabel, zonesDiffer,
} from "./timeZones";

const at = (iso: string) => new Date(iso);

describe("timeZones", () => {
  it("reads the calendar day in a zone", () => {
    expect(dateKeyIn("Europe/London", at("2026-12-17T00:11:00Z"))).toBe("2026-12-17");
    expect(dateKeyIn("America/New_York", at("2026-12-17T00:11:00Z"))).toBe("2026-12-16");
  });

  it("converts a late London show to the next Berlin day", () => {
    expect(convertWallClock("2026-12-16", "23:30", "Europe/London", "Europe/Berlin")).toEqual({
      time: "00:30", dateKey: "2026-12-17", dayShift: 1,
    });
  });

  it("resolves a spring-forward gap forward", () => {
    expect(wallClockToInstant("2027-03-28", "02:30", "Europe/Berlin").toISOString()).toBe("2027-03-28T01:30:00.000Z");
    expect(wallClockToInstant("2026-12-16", "19:30", "Europe/Berlin").toISOString()).toBe("2026-12-16T18:30:00.000Z");
    expect(wallClockToInstant("2026-07-01", "19:30", "Europe/Berlin").toISOString()).toBe("2026-07-01T17:30:00.000Z");
  });

  it("reads the local hour across daylight saving", () => {
    expect(hourIn("Europe/Berlin", at("2026-07-01T17:00:00Z"))).toBe(19);
    expect(hourIn("Europe/Berlin", at("2026-12-01T18:00:00Z"))).toBe(19);
    expect(hourIn("Europe/London", at("2026-12-01T19:00:00Z"))).toBe(19);
  });

  it("falls back to Berlin for an unknown zone", () => {
    expect(isTimeZone("Mars/Base")).toBe(false);
    expect(safeZone("Mars/Base")).toBe("Europe/Berlin");
    expect(safeZone(null, "Europe/London")).toBe("Europe/London");
  });

  it("ends a day at the venue's midnight", () => {
    expect(endOfDayIn("Europe/London", "2026-12-16").toISOString()).toBe("2026-12-17T00:00:00.000Z");
    expect(endOfDayIn("Europe/Berlin", "2026-12-16").toISOString()).toBe("2026-12-16T23:00:00.000Z");
  });

  it("labels zones and clocks", () => {
    expect(zoneOffsetLabel("Europe/Berlin", at("2026-12-01T12:00:00Z"))).toBe("GMT+1");
    expect(zoneOffsetLabel("Europe/London", at("2026-12-01T12:00:00Z"))).toBe("GMT+0");
    expect(zoneOffsetLabel("Asia/Kolkata", at("2026-12-01T12:00:00Z"))).toBe("GMT+5:30");
    expect(zoneOffsetLabel("America/New_York", at("2026-12-01T12:00:00Z"))).toBe("GMT-5");
    expect(zoneCity("America/New_York")).toBe("New York");
    expect(clockIn("Europe/London", at("2026-12-17T00:13:05Z"), true)).toBe("00:13:05");
  });

  it("picks the city zone, else the workspace zone", () => {
    expect(zoneForDate({ city: { time_zone: "Europe/London" } }, "Europe/Berlin")).toBe("Europe/London");
    expect(zoneForDate({ city: { time_zone: null } }, "Europe/Vienna")).toBe("Europe/Vienna");
    expect(zoneForDate(null, null)).toBe("Europe/Berlin");
    expect(zonesDiffer("Europe/Paris", "Europe/Berlin")).toBe(false);
    expect(zonesDiffer("Europe/London", "Europe/Berlin")).toBe(true);
  });

  it("finds a zone from a city name", () => {
    expect(zoneForCityName("London")).toBe("Europe/London");
    expect(zoneForCityName(" new york ")).toBe("America/New_York");
    expect(zoneForCityName("Wien")).toBe("Europe/Vienna");
    expect(zoneForCityName("Tempodrom")).toBeUndefined();
    expect(zoneForCityName("Ro")).toBeUndefined();
  });
});
