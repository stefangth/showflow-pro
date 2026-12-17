// Time zones: the daily send hour is the hour in the WORKSPACE zone
// (organizations.time_zone), and the answer-by line is in each recipient's zone.
import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const LONDON = "00000000-0000-0000-0000-0000000000b1";
const BERLIN = "00000000-0000-0000-0000-0000000000b2";
const cronOK = { "X-Cron-Secret": "s" };

const APP_SETTINGS_SEED = [
  { when: { key: "cron_secret" }, data: { value: "s" } },
  { when: { key: "offer_digest_hour_berlin" }, data: [{ org_id: null, value: 19 }] },
  { when: { key: "offer_response_window_hours" }, data: [{ org_id: null, value: 48 }] },
];

const pendingFor = (artistId: string, userId: string | null) => ({
  id: `b-${artistId}`, artist_id: artistId,
  artists: { id: artistId, name: artistId, email: `${artistId}@x.com`, user_id: userId },
  show_dates: { date: "2026-02-10", shows: { program: "P", sub_program: null }, cities: { name: "London" } },
});

function deps(now: Date, orgs: Array<{ id: string; time_zone?: string | null }>, extra: Record<string, unknown> = {}) {
  return makeFakeDeps({
    now,
    tables: {
      app_settings: APP_SETTINGS_SEED,
      organizations: { data: orgs, error: null },
      bookings: { data: [pendingFor("a1", null)], error: null },
      ...extra,
    },
  });
}

const sentOrgs = (invokeCalls: Array<{ name: string; body: unknown }>) =>
  invokeCalls.filter((c) => c.name === "send-transactional-email")
    .map((c) => (c.body as { org_id: string }).org_id);

Deno.test("send-offer-digest tz: London org, hour 19, sends at 19:00Z in winter", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T19:00:00.000Z"), [{ id: LONDON, time_zone: "Europe/London" }]);
  const res = await handle(makeRequest({ headers: cronOK }), d);
  assertEquals(await res.json(), { digests_sent: 1 });
  assertEquals(sentOrgs(invokeCalls), [LONDON]);
});

Deno.test("send-offer-digest tz: London org, hour 19, is skipped at 18:00Z in winter (19:00 Berlin)", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T18:00:00.000Z"), [{ id: LONDON, time_zone: "Europe/London" }]);
  const body = await (await handle(makeRequest({ headers: cronOK }), d)).json();
  assertEquals(body.skipped, true);
  assertEquals(sentOrgs(invokeCalls), []);
});

Deno.test("send-offer-digest tz: London org, hour 19, sends at 18:00Z in summer (BST)", async () => {
  const { deps: d } = deps(new Date("2026-06-15T18:00:00.000Z"), [{ id: LONDON, time_zone: "Europe/London" }]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 });
});

Deno.test("send-offer-digest tz: Berlin org, hour 19, sends at 18:00Z in winter and 17:00Z in summer", async () => {
  for (const at of ["2026-01-15T18:00:00.000Z", "2026-06-15T17:00:00.000Z"]) {
    const { deps: d } = deps(new Date(at), [{ id: BERLIN, time_zone: "Europe/Berlin" }]);
    assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 }, at);
  }
});

Deno.test("send-offer-digest tz: an org with no zone behaves as Berlin", async () => {
  const winter19Berlin = deps(new Date("2026-01-15T18:00:00.000Z"), [{ id: BERLIN }]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), winter19Berlin.deps)).json(), { digests_sent: 1 });
  const winter19London = deps(new Date("2026-01-15T19:00:00.000Z"), [{ id: BERLIN, time_zone: null }]);
  assertEquals((await (await handle(makeRequest({ headers: cronOK }), winter19London.deps)).json()).skipped, true);
});

Deno.test("send-offer-digest tz: in one run only the org whose local hour matches is processed", async () => {
  const { deps: d, invokeCalls } = deps(new Date("2026-01-15T18:00:00.000Z"), [
    { id: LONDON, time_zone: "Europe/London" },
    { id: BERLIN, time_zone: "Europe/Berlin" },
  ]);
  assertEquals(await (await handle(makeRequest({ headers: cronOK }), d)).json(), { digests_sent: 1 });
  assertEquals(sentOrgs(invokeCalls), [BERLIN]);
});

Deno.test("send-offer-digest tz: answer-by line is in the recipient's zone, else the workspace zone", async () => {
  const { deps: d, invokeCalls } = deps(
    new Date("2026-01-15T19:00:00.000Z"), // 19:00 London; expires 48h later, 2026-01-17T19:00Z
    [{ id: LONDON, time_zone: "Europe/London" }],
    {
      bookings: { data: [pendingFor("a1", "u-ny"), pendingFor("a2", null)], error: null },
      profiles: { data: [{ user_id: "u-ny", time_zone: "America/New_York", detected_time_zone: null }], error: null },
    },
  );
  await handle(makeRequest({ headers: cronOK }), d);
  const expiresByRecipient = Object.fromEntries(
    invokeCalls.filter((c) => c.name === "send-transactional-email").map((c) => {
      const b = c.body as { recipient_email: string; templateData: { offers: Array<{ expires: string }> } };
      return [b.recipient_email, b.templateData.offers[0].expires];
    }),
  );
  assertEquals(expiresByRecipient, {
    "a1@x.com": "17/01/2026, 14:00", // New York
    "a2@x.com": "17/01/2026, 19:00", // no account: London, the workspace zone
  });
});
