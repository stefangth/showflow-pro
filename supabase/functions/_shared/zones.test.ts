import { assertEquals } from "./test-asserts.ts";
import { createFakeClient } from "./testing.ts";
import { formatDeadline, orgZoneOf, recipientZones, showDateTimeZone } from "./zones.ts";

type Admin = Parameters<typeof recipientZones>[0];
function adminWith(opts: Parameters<typeof createFakeClient>[0]) {
  const { client, calls } = createFakeClient(opts);
  return { admin: client as unknown as Admin, calls };
}

Deno.test("orgZoneOf: the org row's zone, else Berlin for a missing or unknown zone", () => {
  assertEquals(orgZoneOf({ id: "o", time_zone: "Europe/London" }), "Europe/London");
  assertEquals(orgZoneOf({ id: "o" }), "Europe/Berlin");
  assertEquals(orgZoneOf({ id: "o", time_zone: null }), "Europe/Berlin");
  assertEquals(orgZoneOf({ id: "o", time_zone: "Mars/Base" }), "Europe/Berlin");
});

Deno.test("recipientZones: profile zone, else detected zone, else the org zone (user_time_zone order)", async () => {
  const { admin, calls } = adminWith({
    tables: {
      profiles: {
        data: [
          { user_id: "u1", time_zone: "America/New_York", detected_time_zone: "Europe/Paris" },
          { user_id: "u2", time_zone: null, detected_time_zone: "Asia/Tokyo" },
          { user_id: "u3", time_zone: null, detected_time_zone: null },
          { user_id: "u4", time_zone: "Not/AZone", detected_time_zone: null },
        ],
        error: null,
      },
    },
  });
  const zones = await recipientZones(admin, ["u1", "u2", "u3", "u4", "u5"], "Europe/London");
  assertEquals(zones.get("u1"), "America/New_York");
  assertEquals(zones.get("u2"), "Asia/Tokyo");
  assertEquals(zones.get("u3"), "Europe/London");
  assertEquals(zones.get("u4"), "Europe/London");
  assertEquals(zones.get("u5"), "Europe/London");
  // One batched read, not one RPC per recipient.
  assertEquals(calls.filter((c) => c.table === "profiles" && c.method === "from").length, 1);
});

Deno.test("recipientZones: no users means no read", async () => {
  const { admin, calls } = adminWith({});
  assertEquals((await recipientZones(admin, [], "Europe/Berlin")).size, 0);
  assertEquals(calls.length, 0);
});

Deno.test("recipientZones: a failed read falls back to the org zone for everyone", async () => {
  const { admin } = adminWith({ tables: { profiles: { data: null, error: { message: "boom" } } } });
  const zones = await recipientZones(admin, ["u1"], "Europe/London");
  assertEquals(zones.get("u1"), "Europe/London");
});

Deno.test("formatDeadline: renders the instant in the given zone", () => {
  const at = new Date("2026-01-15T18:00:00.000Z");
  assertEquals(formatDeadline(at, "Europe/Berlin", "en"), "15/01/2026, 19:00");
  assertEquals(formatDeadline(at, "Europe/London", "en"), "15/01/2026, 18:00");
  assertEquals(formatDeadline(at, "America/New_York", "en"), "15/01/2026, 13:00");
  assertEquals(formatDeadline(at, "Europe/Berlin", "de"), "15.01.2026, 19:00");
});

Deno.test("showDateTimeZone: the RPC's zone; Berlin when it answers nothing; throws on error", async () => {
  const london = adminWith({ rpcs: { show_date_time_zone: { data: "Europe/London", error: null } } });
  assertEquals(await showDateTimeZone(london.admin, "sd1"), "Europe/London");
  const rpcCall = london.calls.find((c) => c.table === "rpc:show_date_time_zone");
  assertEquals(rpcCall?.args[0], { p_show_date: "sd1" });

  const none = adminWith({});
  assertEquals(await showDateTimeZone(none.admin, "sd1"), "Europe/Berlin");

  const broken = adminWith({ rpcs: { show_date_time_zone: { data: null, error: { message: "boom" } } } });
  let threw = false;
  try { await showDateTimeZone(broken.admin, "sd1"); } catch { threw = true; }
  assertEquals(threw, true);
});
