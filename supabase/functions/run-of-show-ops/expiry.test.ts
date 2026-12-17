import { assertEquals } from "../_shared/test-asserts.ts";
import { endOfDayIn } from "../_shared/timeZones.ts";
import {
  defaultExpiryDay,
  isAllowedExpiryDay,
  isIsoDay,
  parseShareExpiryOption,
  SHARE_EXPIRY_OPTIONS,
} from "./expiry.ts";

// --- endOfDayIn(Berlin): the instant 24:00 Europe/Berlin of that calendar day ---
// (the zone defaults to Berlin for an org that never set one)
const berlinEndOfDay = (day: string) => endOfDayIn("Europe/Berlin", day);

Deno.test("berlinEndOfDay: winter (UTC+1)", () => {
  assertEquals(berlinEndOfDay("2026-01-10").toISOString(), "2026-01-10T23:00:00.000Z");
});

Deno.test("berlinEndOfDay: summer (UTC+2)", () => {
  assertEquals(berlinEndOfDay("2026-07-10").toISOString(), "2026-07-10T22:00:00.000Z");
});

Deno.test("berlinEndOfDay: spring switch day and the day before", () => {
  // Clocks go forward on 2026-03-29: that day ends in summer time.
  assertEquals(berlinEndOfDay("2026-03-28").toISOString(), "2026-03-28T23:00:00.000Z");
  assertEquals(berlinEndOfDay("2026-03-29").toISOString(), "2026-03-29T22:00:00.000Z");
});

Deno.test("berlinEndOfDay: autumn switch day and the day before", () => {
  // Clocks go back on 2026-10-25: that day ends in winter time.
  assertEquals(berlinEndOfDay("2026-10-24").toISOString(), "2026-10-24T22:00:00.000Z");
  assertEquals(berlinEndOfDay("2026-10-25").toISOString(), "2026-10-25T23:00:00.000Z");
});

Deno.test("berlinEndOfDay: month and year rollover", () => {
  assertEquals(berlinEndOfDay("2026-12-31").toISOString(), "2026-12-31T23:00:00.000Z");
  assertEquals(berlinEndOfDay("2026-04-30").toISOString(), "2026-04-30T22:00:00.000Z");
});

// --- defaultExpiryDay ---

// 2026-06-01T12:00Z is 14:00 on 2026-06-01 in Berlin.
const NOW = new Date("2026-06-01T12:00:00.000Z");

Deno.test("defaultExpiryDay: a future show date gives the day after it", () => {
  assertEquals(defaultExpiryDay("2026-06-20", NOW), "2026-06-21");
});

Deno.test("defaultExpiryDay: a show date today gives tomorrow", () => {
  assertEquals(defaultExpiryDay("2026-06-01", NOW), "2026-06-02");
});

Deno.test("defaultExpiryDay: a past show date gives tomorrow", () => {
  assertEquals(defaultExpiryDay("2026-05-31", NOW), "2026-06-02");
  assertEquals(defaultExpiryDay("2025-01-01", NOW), "2026-06-02");
});

Deno.test("defaultExpiryDay: uses the Berlin calendar, not UTC", () => {
  // 22:30Z on May 31 is already June 1 in Berlin.
  const lateUtc = new Date("2026-05-31T22:30:00.000Z");
  assertEquals(defaultExpiryDay("2026-05-31", lateUtc), "2026-06-02");
});

Deno.test("defaultExpiryDay: a show date far ahead is capped at today + 90", () => {
  assertEquals(defaultExpiryDay("2027-06-01", NOW), "2026-08-30");
});

Deno.test("defaultExpiryDay: the default is always allowed", () => {
  for (const d of ["2020-01-01", "2026-05-31", "2026-06-01", "2026-06-02", "2026-08-29", "2026-08-30", "2030-01-01"]) {
    assertEquals(isAllowedExpiryDay(defaultExpiryDay(d, NOW), NOW), true, d);
  }
});

// --- defaultExpiryDay with the org option (run_of_show_defaults.share_expiry) ---

Deno.test("defaultExpiryDay: day_after is the default option", () => {
  assertEquals(defaultExpiryDay("2026-06-20", NOW, "day_after"), defaultExpiryDay("2026-06-20", NOW));
});

Deno.test("defaultExpiryDay: week_after gives the show date plus 7", () => {
  assertEquals(defaultExpiryDay("2026-06-20", NOW, "week_after"), "2026-06-27");
});

Deno.test("defaultExpiryDay: week_after that is today or past gives tomorrow", () => {
  // 2026-05-25 + 7 is today (June 1): today becomes tomorrow, as for day_after.
  assertEquals(defaultExpiryDay("2026-05-25", NOW, "week_after"), "2026-06-02");
  assertEquals(defaultExpiryDay("2026-05-01", NOW, "week_after"), "2026-06-02");
});

Deno.test("defaultExpiryDay: show_day gives the show date itself", () => {
  assertEquals(defaultExpiryDay("2026-06-20", NOW, "show_day"), "2026-06-20");
});

Deno.test("defaultExpiryDay: show_day today stays today, a past show_day gives tomorrow", () => {
  assertEquals(defaultExpiryDay("2026-06-01", NOW, "show_day"), "2026-06-01");
  assertEquals(defaultExpiryDay("2026-05-31", NOW, "show_day"), "2026-06-02");
});

Deno.test("defaultExpiryDay: every option is capped at today + 90", () => {
  for (const option of SHARE_EXPIRY_OPTIONS) {
    assertEquals(defaultExpiryDay("2027-06-01", NOW, option), "2026-08-30", option);
  }
  // 2026-08-25 + 7 is past the cap.
  assertEquals(defaultExpiryDay("2026-08-25", NOW, "week_after"), "2026-08-30");
});

Deno.test("defaultExpiryDay: every option gives an allowed day", () => {
  for (const option of SHARE_EXPIRY_OPTIONS) {
    for (const d of ["2020-01-01", "2026-05-25", "2026-05-31", "2026-06-01", "2026-06-02", "2026-08-29", "2026-08-30", "2030-01-01"]) {
      assertEquals(isAllowedExpiryDay(defaultExpiryDay(d, NOW, option), NOW), true, `${option} ${d}`);
    }
  }
});

// --- parseShareExpiryOption: the stored run_of_show_defaults value ---

Deno.test("parseShareExpiryOption: reads share_expiry from the stored object", () => {
  assertEquals(parseShareExpiryOption({ item_seconds: 300, share_expiry: "week_after" }), "week_after");
  assertEquals(parseShareExpiryOption({ share_expiry: "show_day" }), "show_day");
  assertEquals(parseShareExpiryOption({ share_expiry: "day_after" }), "day_after");
});

Deno.test("parseShareExpiryOption: anything else falls back to day_after", () => {
  for (const v of [null, undefined, "week_after", 7, [], {}, { share_expiry: "month_after" }, { share_expiry: 7 }]) {
    assertEquals(parseShareExpiryOption(v), "day_after", JSON.stringify(v) ?? "undefined");
  }
});

// --- isAllowedExpiryDay: today to today + 90, Berlin ---

Deno.test("isAllowedExpiryDay: range edges", () => {
  assertEquals(isAllowedExpiryDay("2026-06-01", NOW), true); // today
  assertEquals(isAllowedExpiryDay("2026-05-31", NOW), false); // yesterday
  assertEquals(isAllowedExpiryDay("2026-08-30", NOW), true); // today + 90
  assertEquals(isAllowedExpiryDay("2026-08-31", NOW), false); // today + 91
});

Deno.test("isAllowedExpiryDay: uses the Berlin calendar for today", () => {
  const lateUtc = new Date("2026-05-31T22:30:00.000Z"); // June 1 in Berlin
  assertEquals(isAllowedExpiryDay("2026-05-31", lateUtc), false);
  assertEquals(isAllowedExpiryDay("2026-06-01", lateUtc), true);
});

Deno.test("isAllowedExpiryDay: malformed or impossible days are refused", () => {
  for (const d of ["", "2026-6-1", "2026-06-31", "2026-02-30", "tomorrow", "2026-06-01T00:00:00Z"]) {
    assertEquals(isAllowedExpiryDay(d, NOW), false, d);
  }
});

Deno.test("isIsoDay: shape and calendar validity", () => {
  assertEquals(isIsoDay("2026-06-01"), true);
  assertEquals(isIsoDay("2028-02-29"), true);
  assertEquals(isIsoDay("2026-02-29"), false);
  assertEquals(isIsoDay("2026-13-01"), false);
  assertEquals(isIsoDay(" 2026-06-01"), false);
});

// --- Time zones: the share link day is in the date's zone (city, else workspace) ---

Deno.test("endOfDayIn: a London share link ends at London midnight", () => {
  assertEquals(endOfDayIn("Europe/London", "2026-01-10").toISOString(), "2026-01-11T00:00:00.000Z");
  assertEquals(endOfDayIn("Europe/London", "2026-07-10").toISOString(), "2026-07-10T23:00:00.000Z");
  assertEquals(endOfDayIn("America/New_York", "2026-01-10").toISOString(), "2026-01-11T05:00:00.000Z");
});

Deno.test("defaultExpiryDay: judges today in the given zone", () => {
  // 22:30Z on May 31: 00:30 June 1 in Berlin, 23:30 May 31 in London (BST).
  const lateUtc = new Date("2026-05-31T22:30:00.000Z");
  assertEquals(defaultExpiryDay("2026-05-31", lateUtc, "day_after", "Europe/Berlin"), "2026-06-02");
  assertEquals(defaultExpiryDay("2026-05-31", lateUtc, "day_after", "Europe/London"), "2026-06-01");
  assertEquals(defaultExpiryDay("2026-05-31", lateUtc, "show_day", "Europe/London"), "2026-05-31");
});

Deno.test("isAllowedExpiryDay: today in the given zone", () => {
  const lateUtc = new Date("2026-05-31T22:30:00.000Z"); // June 1 in Berlin, May 31 in London
  assertEquals(isAllowedExpiryDay("2026-05-31", lateUtc, "Europe/London"), true);
  assertEquals(isAllowedExpiryDay("2026-05-31", lateUtc, "Europe/Berlin"), false);
  assertEquals(isAllowedExpiryDay("2026-08-29", lateUtc, "Europe/London"), true); // London today + 90
  assertEquals(isAllowedExpiryDay("2026-08-30", lateUtc, "Europe/London"), false);
});
