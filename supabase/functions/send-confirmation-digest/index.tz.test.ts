// Time zones: the daily confirmation digest goes out at the configured hour in the
// WORKSPACE zone (organizations.time_zone), default Europe/Berlin.
import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const LONDON = "00000000-0000-0000-0000-0000000000c1";
const BERLIN = "00000000-0000-0000-0000-0000000000c2";
const cronOK = { "X-Cron-Secret": "s" };

const APP_SETTINGS_SEED = [
  { when: { key: "cron_secret" }, data: { value: "s" } },
  { when: { key: "confirmation_digest_hour_berlin" }, data: [{ org_id: null, value: 20 }] },
];

const CONFIRMED = [{
  id: "b1", artist_id: "a1",
  artists: { id: "a1", name: "Jo", email: "jo@x.com", user_id: null },
  show_dates: { date: "2026-02-10", shows: { program: "P", sub_program: null }, cities: { name: "London" } },
}];

function deps(now: Date, orgs: Array<{ id: string; time_zone?: string | null }>) {
  return makeFakeDeps({
    now,
    tables: {
      app_settings: APP_SETTINGS_SEED,
      organizations: { data: orgs, error: null },
      bookings: { data: CONFIRMED, error: null },
    },
  });
}

const sentOrgs = (invokeCalls: Array<{ name: string; body: unknown }>) =>
  invokeCalls.filter((c) => c.name === "send-transactional-email")
    .map((c) => (c.body as { org_id: string }).org_id);

Deno.test("send-confirmation-digest tz: London org, hour 20, sends at 20:00Z in winter", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T20:00:00.000Z"), [{ id: LONDON, time_zone: "Europe/London" }]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 });
  assertEquals(sentOrgs(invokeCalls), [LONDON]);
});

Deno.test("send-confirmation-digest tz: London org, hour 20, is skipped at 19:00Z in winter (20:00 Berlin)", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T19:00:00.000Z"), [{ id: LONDON, time_zone: "Europe/London" }]);
  assertEquals((await (await handle(makeRequest({ headers: cronOK }), d)).json()).skipped, true);
  assertEquals(sentOrgs(invokeCalls), []);
});

Deno.test("send-confirmation-digest tz: Berlin org, hour 20, sends at 19:00Z in winter and 18:00Z in summer", async () => {
  for (const at of ["2026-01-15T19:00:00.000Z", "2026-06-15T18:00:00.000Z"]) {
    const { deps: d } = deps(new Date(at), [{ id: BERLIN, time_zone: "Europe/Berlin" }]);
    assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 }, at);
  }
});

Deno.test("send-confirmation-digest tz: an org with no zone behaves as Berlin", async () => {
  const { deps: d } = deps(new Date("2026-01-15T19:00:00.000Z"), [{ id: BERLIN }]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 });
});

Deno.test("send-confirmation-digest tz: in one run only the org whose local hour matches is processed", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T20:00:00.000Z"), [
    { id: LONDON, time_zone: "Europe/London" },
    { id: BERLIN, time_zone: "Europe/Berlin" },
  ]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 });
  assertEquals(sentOrgs(invokeCalls), [LONDON]);
});
