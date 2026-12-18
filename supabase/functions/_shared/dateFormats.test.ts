import { assertEquals } from "./test-asserts.ts";
import { formatDateLabel, formatDateNumeric, formatDateTimeIn, formatLongDate, recipientFormats } from "./dateFormats.ts";
import { DEFAULT_FORMAT, type DisplayFormat } from "./formats.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const US: DisplayFormat = { dateOrder: "mdy", clock: "h12" };

Deno.test("formatDateLabel: weekday dates in each format and language", () => {
  assertEquals(formatDateLabel("2026-12-30", "en"), "Wed, 30 Dec 2026");
  assertEquals(formatDateLabel("2026-12-30", "en", US), "Wed, Dec 30, 2026");
  assertEquals(formatDateLabel("2026-12-30", "de"), "Mi., 30. Dez. 2026");
  assertEquals(formatDateLabel("TBD", "en"), "TBD");
});

Deno.test("formatDateNumeric and formatLongDate follow the date order", () => {
  assertEquals(formatDateNumeric("2026-12-30", "en", US), "12/30/2026");
  assertEquals(formatDateNumeric("2026-12-30", "de", DEFAULT_FORMAT), "30.12.2026");
  assertEquals(formatLongDate(new Date("2026-12-30T12:00:00Z"), "en", US), "December 30, 2026");
  assertEquals(formatLongDate(new Date("2026-12-30T12:00:00Z"), "en"), "30 December 2026");
});

Deno.test("formatDateTimeIn: date and clock in the zone, in the format", () => {
  const at = new Date("2026-01-15T18:00:00Z");
  assertEquals(formatDateTimeIn(at, "Europe/Berlin", "en"), "15/01/2026, 19:00");
  assertEquals(formatDateTimeIn(at, "Europe/Berlin", "en", US), "01/15/2026, 7:00 PM");
  assertEquals(formatDateTimeIn(at, "Europe/Berlin", "de"), "15.01.2026, 19:00");
});

Deno.test("recipientFormats: each person's choice over the workspace, workspace on a failed read", async () => {
  const ok = {
    from: () => ({ select: () => ({ in: () => Promise.resolve({ data: [{ user_id: "a", date_order: "mdy", clock: null }], error: null }) }) }),
  } as unknown as SupabaseClient;
  const map = await recipientFormats(ok, ["a", "b"], DEFAULT_FORMAT);
  assertEquals(map.get("a"), { dateOrder: "mdy", clock: "h23" });
  assertEquals(map.get("b"), DEFAULT_FORMAT);
  const broken = { from: () => { throw new Error("down"); } } as unknown as SupabaseClient;
  assertEquals((await recipientFormats(broken, ["a"], US)).get("a"), US);
});
