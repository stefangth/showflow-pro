// Time zones: "is this date past" is judged in the date's zone (city zone, else the
// workspace zone, else Berlin), and the reminder's expiry line is in the recipient's zone.
import { assertEquals, assertExists } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const CRON_SECRET = "test-cron-secret";
const cronReq = () => makeRequest({ headers: { "X-Cron-Secret": CRON_SECRET } });

// 22:30Z on June 1: 00:30 on June 2 in Berlin, 23:30 on June 1 in London (BST).
const LATE_JUNE_1 = new Date("2026-06-01T22:30:00.000Z");

const OPEN_TIER = { id: "tier-1", show_date_id: "sd-1", tier: 1 };
const showDate = (city: { time_zone: string | null } | null, organization: { time_zone: string | null } | null) => ({
  id: "sd-1",
  date: "2026-06-01",
  city_id: "city-1",
  org_id: "00000000-0000-0000-0000-000000000001",
  show: { program: "Ballet", sub_program: null, main_cast_slots: 2, understudy_slots: 0 },
  city,
  organization,
});

function escalationDeps(sd: ReturnType<typeof showDate>, now = LATE_JUNE_1) {
  return makeFakeDeps({
    tables: {
      app_settings: [{ when: { key: "cron_secret" }, data: { value: CRON_SECRET }, error: null }],
      show_date_offer_tiers: { data: [OPEN_TIER], error: null },
      show_dates: { data: sd, error: null },
      bookings: { data: [], error: null },
      notifications: { data: null, error: null },
      org_memberships: { data: [{ user_id: "admin-1" }], error: null },
    },
    rpcs: {
      expire_soft_bookings: { data: null, error: null },
      resolve_show_assignments: { data: [], error: null },
    },
    usersById: { "admin-1": { email: "admin@example.com" } },
    now,
  });
}

Deno.test("expire-offers tz: a London city date is still today at 23:30 London and escalates", async () => {
  const { deps } = escalationDeps(showDate({ time_zone: "Europe/London" }, { time_zone: "Europe/Berlin" }));
  assertEquals((await (await handle(cronReq(), deps)).json()).escalations, 1);
});

Deno.test("expire-offers tz: a London workspace date (no city zone) is still today and escalates", async () => {
  const { deps } = escalationDeps(showDate({ time_zone: null }, { time_zone: "Europe/London" }));
  assertEquals((await (await handle(cronReq(), deps)).json()).escalations, 1);
});

Deno.test("expire-offers tz: the same date in a Berlin workspace is already past and never escalates", async () => {
  const { deps } = escalationDeps(showDate({ time_zone: null }, { time_zone: "Europe/Berlin" }));
  assertEquals((await (await handle(cronReq(), deps)).json()).escalations, 0);
  // No zone at all behaves as Berlin.
  const bare = escalationDeps(showDate(null, null));
  assertEquals((await (await handle(cronReq(), bare.deps)).json()).escalations, 0);
});

Deno.test("expire-offers tz: the open tier scan reads the zones and prefilters on the earliest today anywhere", async () => {
  // 10:00Z on June 2 is still June 1 at UTC-12, so a June 1 date in a far west zone stays in the scan.
  const { deps, calls } = escalationDeps(showDate(null, null), new Date("2026-06-02T10:00:00.000Z"));
  await handle(cronReq(), deps);
  const gte = calls.find((c) => c.table === "show_date_offer_tiers" && c.method === "gte");
  assertEquals(gte?.args, ["show_dates.date", "2026-06-01"]);
  const sdSelect = calls.find((c) => c.table === "show_dates" && c.method === "select");
  const cols = String(sdSelect?.args[0]);
  assertEquals(cols.includes("city:cities(time_zone)") && cols.includes("organization:organizations(time_zone)"), true, cols);
});

Deno.test("expire-offers tz: reminder expiry line is in the recipient's zone, else the workspace zone", async () => {
  const ORG_ID = "org-1";
  const now = new Date("2026-01-15T12:00:00.000Z");
  const expires = new Date("2026-01-15T20:00:00.000Z"); // 20:00 London, 15:00 New York
  const due = (artistId: string, userId: string | null) => ({
    id: `booking-${artistId}`, artist_id: artistId, offer_expires_at: expires.toISOString(),
    artists: { id: artistId, name: artistId, email: `${artistId}@example.com`, user_id: userId },
    show_dates: { date: "2026-02-01", custom: null, show_id: "show-1", city_id: "city-1", shows: { program: "Ballet", sub_program: null } },
  });
  const { deps, invokeCalls } = makeFakeDeps({
    now,
    tables: {
      app_settings: [
        { when: { key: "cron_secret" }, data: { value: CRON_SECRET } },
        { when: { key: "booking_flow" }, data: [{ org_id: ORG_ID, value: { expiry_reminder: true } }] },
      ],
      organizations: { data: [{ id: ORG_ID, time_zone: "Europe/London" }], error: null },
      show_date_offer_tiers: { data: [], error: null },
      bookings: { data: [due("ny", "u-ny"), due("guest", null)], error: null },
      profiles: { data: [{ user_id: "u-ny", time_zone: "America/New_York", detected_time_zone: null }], error: null },
    },
    rpcs: { expire_soft_bookings: { data: null, error: null }, resolve_user_contacts: { data: [], error: null } },
  });
  assertEquals((await handle(cronReq(), deps)).status, 200);
  const byRecipient = Object.fromEntries(
    invokeCalls.filter((c) => (c.body as { template_name?: string }).template_name === "offer-expiry-reminder").map((c) => {
      const b = c.body as { recipient_email: string; templateData: { offers: Array<{ expiresAt: string }> } };
      return [b.recipient_email, b.templateData.offers[0].expiresAt];
    }),
  );
  assertExists(byRecipient["ny@example.com"]);
  assertEquals(byRecipient, {
    "ny@example.com": "15/01/2026, 15:00",
    "guest@example.com": "15/01/2026, 20:00",
  });
});
