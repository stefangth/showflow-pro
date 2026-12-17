// Time zones: "is this date past" is judged in the date's zone (city zone, else the
// workspace zone, else Berlin), so an at-risk London date still alerts at 23:30 London.
import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const CRON_OK = { "X-Cron-Secret": "secret-val" };
// 22:30Z on June 1: 00:30 on June 2 in Berlin, 23:30 on June 1 in London (BST).
const LATE_JUNE_1 = new Date("2026-06-01T22:30:00.000Z");

function deps(city: { time_zone: string | null } | null, organization: { time_zone: string | null } | null) {
  return makeFakeDeps({
    now: LATE_JUNE_1,
    tables: {
      app_settings: [{ when: { key: "cron_secret" }, data: { value: "secret-val" } }],
      show_date_offer_tiers: { data: [{ id: "tier-1", show_date_id: "sd-1", tier: 1 }], error: null },
      notifications: { data: [], error: null },
      show_dates: {
        data: {
          id: "sd-1", date: "2026-06-01", city_id: "city-1", org_id: "00000000-0000-0000-0000-000000000001",
          show: { program: "P", sub_program: "S", main_cast_slots: 2, understudy_slots: 0 },
          city, organization,
        },
        error: null,
      },
      bookings: { data: [], error: null }, // 0 filled, need 2: at risk unless the date is past
    },
    rpcs: { resolve_show_assignments: { data: [{ producer_user_id: "prod-1" }], error: null } },
  });
}

Deno.test("tier-at-risk-watcher tz: a London city date is still today at 23:30 London and alerts", async () => {
  const { deps: d } = deps({ time_zone: "Europe/London" }, { time_zone: "Europe/Berlin" });
  assertEquals((await (await handle(makeRequest({ headers: CRON_OK }), d)).json()).at_risk_count, 1);
});

Deno.test("tier-at-risk-watcher tz: a London workspace date (no city zone) is still today and alerts", async () => {
  const { deps: d } = deps(null, { time_zone: "Europe/London" });
  assertEquals((await (await handle(makeRequest({ headers: CRON_OK }), d)).json()).at_risk_count, 1);
});

Deno.test("tier-at-risk-watcher tz: the same date in Berlin (or with no zone) is past and never alerts", async () => {
  for (const org of [{ time_zone: "Europe/Berlin" }, null]) {
    const { deps: d, calls } = deps(null, org);
    assertEquals((await (await handle(makeRequest({ headers: CRON_OK }), d)).json()).at_risk_count, 0);
    const sel = calls.find((c) => c.table === "show_dates" && c.method === "select");
    const cols = String(sel?.args[0]);
    assertEquals(cols.includes("city:cities(time_zone)") && cols.includes("organization:organizations(time_zone)"), true, cols);
  }
});
