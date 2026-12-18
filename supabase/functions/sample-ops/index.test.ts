import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";
import { FEATURE_KEYS } from "../_shared/entitlements.ts";
import { handle } from "./index.ts";

const SECRET = "s3cret";
const cronReq = (body: unknown = { action: "reseed" }) =>
  makeRequest({ headers: { "X-Cron-Secret": SECRET }, body });

const ALL = [
  { sample_kind: "production", sample_lang: "en" },
  { sample_kind: "production", sample_lang: "de" },
  { sample_kind: "staffing", sample_lang: "en" },
  { sample_kind: "staffing", sample_lang: "de" },
  { sample_kind: "sport", sample_lang: "en" },
  { sample_kind: "sport", sample_lang: "de" },
];

function rpcCalls(calls: Array<{ table: string; args: unknown[] }>, name: string) {
  return calls.filter((c) => c.table === `rpc:${name}`);
}

Deno.test("sample-ops: no auth is 401", async () => {
  const { deps } = makeFakeDeps();
  const res = await handle(makeRequest({ body: { action: "reseed" } }), deps);
  assertEquals(res.status, 401);
});

Deno.test("sample-ops: a wrong cron secret is 401 and provisions nothing", async () => {
  const { deps, calls } = makeFakeDeps({ rpcs: { get_cron_secret: { data: SECRET } } });
  const res = await handle(makeRequest({ headers: { "X-Cron-Secret": "nope" }, body: { action: "reseed" } }), deps);
  assertEquals(res.status, 401);
  assertEquals(rpcCalls(calls, "provision_sample_org").length, 0);
});

Deno.test("sample-ops: a non-super-admin JWT is 403", async () => {
  const { deps } = makeFakeDeps({ authUser: { id: "u1" }, tables: { platform_admins: { data: null, error: null } } });
  const res = await handle(makeRequest({ headers: { Authorization: "Bearer jwt" }, body: { action: "reseed" } }), deps);
  assertEquals(res.status, 403);
});

Deno.test("sample-ops: an unknown action is 400", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: SECRET } } });
  const res = await handle(cronReq({ action: "wipe-everything" }), deps);
  assertEquals(res.status, 400);
});

Deno.test("sample-ops: cron secret on an empty database provisions six samples, then reseeds once", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, reseed_sample_orgs: { data: 6, error: null } },
    tables: { organizations: { data: [], error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true, provisioned: 6, reseeded: 6 });

  const prov = rpcCalls(calls, "provision_sample_org");
  assertEquals(prov.length, 6);
  const pairs = prov.map((c) => {
    const a = c.args[0] as { p_kind: string; p_lang: string; p_features: string[] };
    return `${a.p_kind}-${a.p_lang}`;
  }).sort();
  assertEquals(pairs, ["production-de", "production-en", "sport-de", "sport-en", "staffing-de", "staffing-en"]);
  // every entitlement is passed through, but language_packages only for the German samples
  const featuresByPair = new Map(prov.map((c) => {
    const a = c.args[0] as { p_kind: string; p_lang: string; p_features: string[] };
    return [`${a.p_kind}-${a.p_lang}`, a.p_features] as const;
  }));
  const withoutLang = [...FEATURE_KEYS].filter((k) => k !== "language_packages");
  assertEquals(featuresByPair.get("production-en"), withoutLang);
  assertEquals(featuresByPair.get("staffing-en"), withoutLang);
  assertEquals(featuresByPair.get("production-de"), [...FEATURE_KEYS]);
  assertEquals(featuresByPair.get("staffing-de"), [...FEATURE_KEYS]);
  assertEquals(featuresByPair.get("sport-en"), withoutLang);
  assertEquals(featuresByPair.get("sport-de"), [...FEATURE_KEYS]);

  const reseed = rpcCalls(calls, "reseed_sample_orgs");
  assertEquals(reseed.length, 1);
  assertEquals(reseed[0].args[0], { p_force: false });

  // provisioning came before the reseed
  const order = calls.map((c) => c.table).filter((t) => t === "rpc:provision_sample_org" || t === "rpc:reseed_sample_orgs");
  assertEquals(order[order.length - 1], "rpc:reseed_sample_orgs");
});

Deno.test("sample-ops: synthetic users can never sign in (banned, confirmed, random password, example.com)", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET } },
    tables: { organizations: { data: [], error: null } },
  });
  const res = await handle(cronReq(), deps);
  const text = JSON.stringify(await res.json());
  const creates = calls.filter((c) => c.table === "auth.admin.createUser").map((c) => c.args[0] as Record<string, unknown>);
  assertEquals(creates.length, 6);
  const emails = creates.map((c) => c.email).sort();
  assertEquals(emails, [
    "sample-production-de@example.com", "sample-production-en@example.com",
    "sample-sport-de@example.com", "sample-sport-en@example.com",
    "sample-staffing-de@example.com", "sample-staffing-en@example.com",
  ]);
  const passwords = new Set<string>();
  for (const c of creates) {
    assertEquals(c.ban_duration, "876000h");
    assertEquals(c.email_confirm, true);
    assertEquals(typeof c.password === "string" && (c.password as string).length >= 32, true);
    passwords.add(c.password as string);
    assertEquals(text.includes(c.password as string), false, "password never returned");
  }
  assertEquals(passwords.size, 6);
  // the created user's id is what the RPC receives
  const prov = rpcCalls(calls, "provision_sample_org").map((c) => (c.args[0] as { p_artist_user_id: string }).p_artist_user_id).sort();
  assertEquals(prov, ["created-user-1", "created-user-2", "created-user-3", "created-user-4", "created-user-5", "created-user-6"]);
});

Deno.test("sample-ops: a second run provisions zero and only reseeds", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, reseed_sample_orgs: { data: 0, error: null } },
    tables: { organizations: { data: ALL, error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(await res.json(), { ok: true, provisioned: 0, reseeded: 0 });
  assertEquals(rpcCalls(calls, "provision_sample_org").length, 0);
  assertEquals(calls.filter((c) => c.table === "auth.admin.createUser").length, 0);
  assertEquals(rpcCalls(calls, "reseed_sample_orgs").length, 1);
});

Deno.test("sample-ops: force is passed through to reseed_sample_orgs", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, reseed_sample_orgs: { data: 4, error: null } },
    tables: { organizations: { data: ALL, error: null } },
  });
  await handle(cronReq({ action: "reseed", force: true }), deps);
  assertEquals(rpcCalls(calls, "reseed_sample_orgs")[0].args[0], { p_force: true });
});

Deno.test("sample-ops: a super-admin JWT is accepted", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "sa" },
    tables: { platform_admins: { data: { user_id: "sa" }, error: null }, organizations: { data: ALL, error: null } },
    rpcs: { reseed_sample_orgs: { data: 1, error: null } },
  });
  const res = await handle(makeRequest({ headers: { Authorization: "Bearer jwt" }, body: { action: "reseed" } }), deps);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).reseeded, 1);
});

Deno.test("sample-ops: a failed provision deletes the orphan user, reports 500 and still reseeds the rest", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: {
      get_cron_secret: { data: SECRET },
      provision_sample_org: { data: null, error: { message: "boom" } },
      reseed_sample_orgs: { data: 0, error: null },
    },
    tables: { organizations: { data: [], error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.ok, false);
  assertEquals(body.provisioned, 0);
  assertEquals(calls.filter((c) => c.table === "auth.admin.deleteUser").length, 6);
});

Deno.test("sample-ops: a failing reseed RPC is a 500", async () => {
  const { deps } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, reseed_sample_orgs: { data: null, error: { message: "nope" } } },
    tables: { organizations: { data: ALL, error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 500);
});

Deno.test("sample-ops: a sample left stale after the reseed is a 500 that names it, and keeps the partial success", async () => {
  const { deps } = makeFakeDeps({
    rpcs: {
      get_cron_secret: { data: SECRET },
      reseed_sample_orgs: { data: 3, error: null },
      sample_stale_samples: { data: ["staffing/de"], error: null },
    },
    tables: { organizations: { data: ALL, error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { ok: false, provisioned: 0, reseeded: 3, stale: ["staffing/de"] });
});

Deno.test("sample-ops: no stale sample after the reseed stays a 200", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: {
      get_cron_secret: { data: SECRET },
      reseed_sample_orgs: { data: 4, error: null },
      sample_stale_samples: { data: [], error: null },
    },
    tables: { organizations: { data: ALL, error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 200);
  // the stale check comes after the reseed
  const order = calls.map((c) => c.table).filter((t) => t === "rpc:reseed_sample_orgs" || t === "rpc:sample_stale_samples");
  assertEquals(order, ["rpc:reseed_sample_orgs", "rpc:sample_stale_samples"]);
});

Deno.test("sample-ops: a failing stale check is a 500 (fails closed)", async () => {
  const { deps } = makeFakeDeps({
    rpcs: {
      get_cron_secret: { data: SECRET },
      reseed_sample_orgs: { data: 4, error: null },
      sample_stale_samples: { data: null, error: { message: "nope" } },
    },
    tables: { organizations: { data: ALL, error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(res.status, 500);
});

Deno.test("sample-ops: synthetic users are marked as sample logins", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET } },
    tables: { organizations: { data: [], error: null } },
  });
  await handle(cronReq(), deps);
  const creates = calls.filter((c) => c.table === "auth.admin.createUser").map((c) => c.args[0] as Record<string, unknown>);
  for (const c of creates) assertEquals(c.app_metadata, { showflow_sample: true });
});

Deno.test("sample-ops: reuses an existing sample login and bans it again", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, get_user_id_by_email: { data: "old-sample" } },
    createUserResult: { data: null, error: { message: "already registered" } },
    usersById: { "old-sample": { app_metadata: { showflow_sample: true } } },
    tables: { organizations: { data: [], error: null } },
  });
  await handle(cronReq(), deps);
  const prov = rpcCalls(calls, "provision_sample_org").map((c) => (c.args[0] as { p_artist_user_id: string }).p_artist_user_id);
  assertEquals(prov.length, 6);
  assertEquals(prov.every((id) => id === "old-sample"), true);
  const bans = calls.filter((c) => c.table === "auth.admin.updateUserById");
  assertEquals(bans.length >= 1, true);
  assertEquals((bans[0].args[1] as { ban_duration: string }).ban_duration, "876000h");
});

Deno.test("sample-ops: never reuses a login that is not a sample login", async () => {
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: SECRET }, get_user_id_by_email: { data: "real-person" } },
    createUserResult: { data: null, error: { message: "already registered" } },
    usersById: { "real-person": { app_metadata: {} } },
    tables: { organizations: { data: [], error: null } },
  });
  const res = await handle(cronReq(), deps);
  assertEquals(rpcCalls(calls, "provision_sample_org").length, 0);
  assertEquals(calls.filter((c) => c.table === "auth.admin.updateUserById").length, 0);
  assertEquals(res.status >= 500, true);
});
