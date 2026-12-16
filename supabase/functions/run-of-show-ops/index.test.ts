import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest, type FakeDepsOptions, type RecordedCall, type TableSeed } from "../_shared/testing.ts";
import { handle } from "./index.ts";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const SHEET = "33333333-3333-4333-8333-333333333333";
const SHOW_DATE = "44444444-4444-4444-8444-444444444444";
const LINK = "55555555-5555-4555-8555-555555555555";
const USER = "66666666-6666-4666-8666-666666666666";
const TOKEN = "a".repeat(64);

// The fake's default clock: 2026-06-01T12:00Z (14:00 Berlin, June 1).
const AUTH = { Authorization: "Bearer user-jwt" };

type Role = "admin" | "producer" | "artist" | null;

/** Share link table seed: active-link list for the count, insert result, revoke lookup. */
function linkSeed(opts: { active?: number; linkOrg?: string | null; insertError?: unknown; updateError?: unknown } = {}): TableSeed {
  const active = Array.from({ length: opts.active ?? 0 }, (_, i) => ({ id: `l${i}` }));
  return [
    { when: { sheet_id: SHEET, __write: false }, data: active },
    { when: { id: LINK, __write: false }, data: opts.linkOrg === null ? null : { org_id: opts.linkOrg ?? ORG } },
    { when: { id: LINK, __write: true }, data: null, error: opts.updateError ?? null },
    {
      when: { __write: true },
      data: opts.insertError ? null : { id: LINK, token: TOKEN, expires_at: "2026-06-21T22:00:00+00:00" },
      error: opts.insertError ?? null,
    },
  ];
}

function setup(opts: {
  role?: Role;
  sampleKind?: string | null;
  capability?: boolean;
  feature?: boolean;
  sheet?: { org_id: string; show_date_id: string } | null;
  showDate?: string;
  links?: TableSeed;
  /** org_memberships seed override (cross-org cases). */
  memberships?: TableSeed;
  authUser?: { id: string } | null;
  superAdmin?: boolean;
  /** app_settings seed (run_of_show_share_links, run_of_show_defaults). Absent: no rows. */
  settings?: TableSeed;
} = {}) {
  const role = opts.role === undefined ? "admin" : opts.role;
  const rpcs: FakeDepsOptions["rpcs"] = {
    is_capability_enabled: { data: opts.capability ?? false, error: null },
    is_feature_enabled: { data: opts.feature ?? true, error: null },
  };
  return makeFakeDeps({
    authUser: opts.authUser === undefined ? { id: USER } : opts.authUser,
    tables: {
      run_of_show_sheets: { data: opts.sheet === undefined ? { org_id: ORG, show_date_id: SHOW_DATE } : opts.sheet, error: null },
      show_dates: { data: { date: opts.showDate ?? "2026-06-20" }, error: null },
      org_memberships: opts.memberships ?? { data: role ? { role } : null, error: null },
      platform_admins: { data: opts.superAdmin ? { user_id: USER } : null, error: null },
      organizations: { data: { sample_kind: opts.sampleKind ?? null }, error: null },
      run_of_show_share_links: opts.links ?? linkSeed(),
      ...(opts.settings ? { app_settings: opts.settings } : {}),
    },
    rpcs,
  });
}

/** app_settings rows by key, the shape resolveOrgSetting reads ({ org_id, value }[]). */
function settingsSeed(byKey: Record<string, Array<{ org_id: string | null; value: unknown }>>, error: unknown = null): TableSeed {
  return [
    ...Object.entries(byKey).map(([key, rows]) => ({ when: { key }, data: error ? null : rows, error })),
    { data: error ? null : [], error },
  ];
}

const create = (extra: Record<string, unknown> = {}, headers: Record<string, string> = AUTH) =>
  makeRequest({ headers, body: { action: "link_create", sheet_id: SHEET, ...extra } });
const revoke = (extra: Record<string, unknown> = {}, headers: Record<string, string> = AUTH) =>
  makeRequest({ headers, body: { action: "link_revoke", link_id: LINK, ...extra } });

const wrote = (calls: RecordedCall[]) =>
  calls.some((c) => c.table === "run_of_show_share_links" && ["insert", "update", "upsert", "delete"].includes(c.method));
const insertPayload = (calls: RecordedCall[]) =>
  calls.find((c) => c.table === "run_of_show_share_links" && c.method === "insert")?.args[0] as Record<string, unknown>;
const updateCall = (calls: RecordedCall[]) =>
  calls.find((c) => c.table === "run_of_show_share_links" && c.method === "update");
const tableCalls = (calls: RecordedCall[], table: string) => calls.filter((c) => c.table === table);

// --- method, body, shape ---

Deno.test("run-of-show-ops: OPTIONS gives the preflight", async () => {
  const { deps } = setup();
  const res = await handle(makeRequest({ method: "OPTIONS" }), deps);
  assertEquals(res.status, 204);
});

Deno.test("run-of-show-ops: GET gives 405", async () => {
  const { deps, calls } = setup();
  const res = await handle(makeRequest({ method: "GET", headers: AUTH }), deps);
  assertEquals(res.status, 405);
  assertEquals(calls.length, 0);
});

Deno.test("run-of-show-ops: invalid JSON gives 400 bad_request", async () => {
  const { deps } = setup();
  const req = new Request("http://localhost/fn", { method: "POST", headers: AUTH, body: "{nope" });
  const res = await handle(req, deps);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: "bad_request" });
});

Deno.test("run-of-show-ops: unknown action gives 400 bad_request with no table read", async () => {
  const { deps, calls } = setup();
  const res = await handle(makeRequest({ headers: AUTH, body: { action: "link_list", sheet_id: SHEET } }), deps);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: "bad_request" });
  assertEquals(calls.filter((c) => c.method === "from").length, 0);
});

Deno.test("run-of-show-ops: missing or malformed ids give 400 bad_request with no table read", async () => {
  for (const body of [
    { action: "link_create" },
    { action: "link_create", sheet_id: "not-a-uuid" },
    { action: "link_create", sheet_id: 42 },
    { action: "link_revoke" },
    { action: "link_revoke", link_id: `${LINK}x` },
  ]) {
    const { deps, calls } = setup();
    const res = await handle(makeRequest({ headers: AUTH, body }), deps);
    assertEquals(res.status, 400, JSON.stringify(body));
    assertEquals(await res.json(), { error: "bad_request" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: malformed expires_on gives 400 bad_request", async () => {
  for (const expires_on of ["2026-6-21", "next week", 20260621, "2026-02-30"]) {
    const { deps, calls } = setup();
    const res = await handle(create({ expires_on }), deps);
    assertEquals(res.status, 400, String(expires_on));
    assertEquals(await res.json(), { error: "bad_request" });
    assertEquals(wrote(calls), false);
  }
});

// --- authentication ---

Deno.test("run-of-show-ops: no Authorization gives 401 on both actions, nothing read or written", async () => {
  for (const req of [create({}, {}), revoke({}, {})]) {
    const { deps, calls } = setup();
    const res = await handle(req, deps);
    assertEquals(res.status, 401);
    assertEquals(tableCalls(calls, "run_of_show_sheets").length, 0);
    assertEquals(tableCalls(calls, "run_of_show_share_links").length, 0);
  }
});

Deno.test("run-of-show-ops: an invalid JWT gives 401 before any lookup", async () => {
  const { deps, calls } = setup({ authUser: null });
  const res = await handle(create(), deps);
  assertEquals(res.status, 401);
  assertEquals(tableCalls(calls, "run_of_show_sheets").length, 0);
});

// --- link_create ---

Deno.test("run-of-show-ops: admin creates a link with the Berlin end of the default day", async () => {
  const { deps, calls } = setup();
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), {
    ok: true,
    link: { id: LINK, token: TOKEN, expires_at: "2026-06-21T22:00:00+00:00" },
  });
  // Show date 2026-06-20 → default day 2026-06-21 → 24:00 CEST = 22:00Z.
  assertEquals(insertPayload(calls), {
    sheet_id: SHEET,
    expires_at: "2026-06-21T22:00:00.000Z",
    created_by: USER,
  });
  // org_id is never sent: the trigger derives it from the sheet.
  assertEquals("org_id" in insertPayload(calls), false);
  // Admins never reach the capability check.
  assertEquals(calls.some((c) => c.table === "rpc:is_capability_enabled"), false);
  // The show date was read for its date.
  assertEquals(calls.some((c) => c.table === "show_dates" && c.method === "eq" && c.args[1] === SHOW_DATE), true);
});

Deno.test("run-of-show-ops: link_create honours a valid expires_on", async () => {
  const { deps, calls } = setup();
  const res = await handle(create({ expires_on: "2026-07-10" }), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).expires_at, "2026-07-10T22:00:00.000Z");
});

Deno.test("run-of-show-ops: expires_on out of range gives 400 invalid_expiry, nothing written", async () => {
  for (const expires_on of ["2026-05-31", "2026-08-31", "2030-01-01"]) {
    const { deps, calls } = setup();
    const res = await handle(create({ expires_on }), deps);
    assertEquals(res.status, 400, expires_on);
    assertEquals(await res.json(), { error: "invalid_expiry" });
    assertEquals(wrote(calls), false);
  }
});

Deno.test("run-of-show-ops: expires_on at the edges (today, today + 90) is allowed", async () => {
  for (const [day, iso] of [["2026-06-01", "2026-06-01T22:00:00.000Z"], ["2026-08-30", "2026-08-30T22:00:00.000Z"]]) {
    const { deps, calls } = setup();
    const res = await handle(create({ expires_on: day }), deps);
    assertEquals(res.status, 200, day);
    assertEquals(insertPayload(calls).expires_at, iso);
  }
});

Deno.test("run-of-show-ops: the eleventh active link gives 409 too_many_links, nothing written", async () => {
  const { deps, calls } = setup({ links: linkSeed({ active: 10 }) });
  const res = await handle(create(), deps);
  assertEquals(res.status, 409);
  assertEquals(await res.json(), { error: "too_many_links" });
  assertEquals(wrote(calls), false);
  // Only active links count: not revoked and not yet expired.
  const shareCalls = tableCalls(calls, "run_of_show_share_links");
  assertEquals(shareCalls.some((c) => c.method === "is" && c.args[0] === "revoked_at" && c.args[1] === null), true);
  assertEquals(
    shareCalls.some((c) => c.method === "gt" && c.args[0] === "expires_at" && c.args[1] === "2026-06-01T12:00:00.000Z"),
    true,
  );
});

Deno.test("run-of-show-ops: nine active links still allow a tenth", async () => {
  const { deps, calls } = setup({ links: linkSeed({ active: 9 }) });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  assertEquals(wrote(calls), true);
});

Deno.test("run-of-show-ops: unknown sheet gives 404 not_found, nothing written", async () => {
  const { deps, calls } = setup({ sheet: null });
  const res = await handle(create(), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { error: "not_found" });
  assertEquals(wrote(calls), false);
  assertEquals(tableCalls(calls, "org_memberships").length, 0);
});

Deno.test("run-of-show-ops: an insert error gives 500 with a generic body", async () => {
  const { deps } = setup({ links: linkSeed({ insertError: { message: "boom: secret detail" } }) });
  const res = await handle(create(), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: "write_failed" });
});

// --- link_revoke ---

Deno.test("run-of-show-ops: admin revokes, filtered on org_id and revoked_at is null", async () => {
  const { deps, calls } = setup();
  const res = await handle(revoke(), deps);
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { ok: true });
  assertEquals(updateCall(calls)?.args[0], { revoked_at: "2026-06-01T12:00:00.000Z" });
  const after = calls.slice(calls.indexOf(updateCall(calls)!));
  assertEquals(after.some((c) => c.method === "eq" && c.args[0] === "id" && c.args[1] === LINK), true);
  assertEquals(after.some((c) => c.method === "eq" && c.args[0] === "org_id" && c.args[1] === ORG), true);
  assertEquals(after.some((c) => c.method === "is" && c.args[0] === "revoked_at" && c.args[1] === null), true);
});

Deno.test("run-of-show-ops: unknown link gives 404 not_found, nothing written", async () => {
  const { deps, calls } = setup({ links: linkSeed({ linkOrg: null }) });
  const res = await handle(revoke(), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { error: "not_found" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: a revoke write error gives 500 with a generic body", async () => {
  const { deps } = setup({ links: linkSeed({ updateError: { message: "boom" } }) });
  const res = await handle(revoke(), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: "write_failed" });
});

// --- producer and capability ---

Deno.test("run-of-show-ops: producer with the capability creates and revokes", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({ role: "producer", capability: true });
    const res = await handle(req, deps);
    assertEquals(res.status, 200);
    assertEquals(wrote(calls), true);
    const cap = calls.find((c) => c.table === "rpc:is_capability_enabled");
    assertEquals(cap?.args[0], { _org: ORG, _capability: "producer_can_edit_run_of_show" });
  }
});

Deno.test("run-of-show-ops: producer with the capability off gets 403 capability_disabled on both actions, nothing written", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({ role: "producer", capability: false });
    const res = await handle(req, deps);
    assertEquals(res.status, 403);
    assertEquals(await res.json(), { error: "capability_disabled" });
    assertEquals(wrote(calls), false);
  }
});

Deno.test("run-of-show-ops: an artist gets 403 on both actions, nothing written", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({ role: "artist" });
    const res = await handle(req, deps);
    assertEquals(res.status, 403);
    assertEquals(wrote(calls), false);
  }
});

Deno.test("run-of-show-ops: a member of another org gets 403 on both actions, nothing written", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({
      capability: true,
      memberships: [
        // No seat in the row's org; a seat elsewhere (the seat's role is irrelevant here).
        { when: { org_id: ORG }, data: null },
        { data: { role: "admin" } },
      ],
    });
    const res = await handle(req, deps);
    assertEquals(res.status, 403);
    assertEquals(await res.json(), { error: "Forbidden" });
    assertEquals(wrote(calls), false);
  }
});

Deno.test("run-of-show-ops: a non-member gets 403 Forbidden even with the feature off, entitlement never asked", async () => {
  const { deps, calls } = setup({ role: null, feature: false });
  const res = await handle(create(), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "Forbidden" });
  assertEquals(calls.some((c) => c.table === "rpc:is_feature_enabled"), false);
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: a super-admin passes the admin branch", async () => {
  const { deps, calls } = setup({ role: null, superAdmin: true });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  assertEquals(calls.some((c) => c.table === "rpc:is_capability_enabled"), false);
});

// --- sample org, entitlement ---

Deno.test("run-of-show-ops: a sample org gives 403 sample_read_only on both actions, nothing written", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({ role: "admin", sampleKind: "production" });
    const res = await handle(req, deps);
    assertEquals(res.status, 403);
    assertEquals(await res.json(), { error: "sample_read_only" });
    assertEquals(wrote(calls), false);
    // The sample refusal is returned as is; the producer branch is never tried.
    assertEquals(calls.some((c) => c.table === "rpc:is_capability_enabled"), false);
  }
});

Deno.test("run-of-show-ops: entitlement off gives 403 feature_disabled on both actions, nothing written", async () => {
  for (const req of [create(), revoke()]) {
    const { deps, calls } = setup({ feature: false });
    const res = await handle(req, deps);
    assertEquals(res.status, 403);
    assertEquals(await res.json(), { error: "feature_disabled" });
    assertEquals(wrote(calls), false);
    const feat = calls.find((c) => c.table === "rpc:is_feature_enabled");
    assertEquals(feat?.args[0], { _org: ORG, _feature: "run_of_show" });
  }
});

// --- the org always comes from the row ---

Deno.test("run-of-show-ops: a body org_id of another org changes nothing (gate asks about the row's org)", async () => {
  for (const req of [create({ org_id: OTHER_ORG }), revoke({ org_id: OTHER_ORG })]) {
    const { deps, calls } = setup({
      memberships: [
        { when: { org_id: ORG }, data: { role: "admin" } },
        { when: { org_id: OTHER_ORG }, data: null },
      ],
    });
    const res = await handle(req, deps);
    assertEquals(res.status, 200);
    const orgEqs = tableCalls(calls, "org_memberships")
      .filter((c) => c.method === "eq" && c.args[0] === "org_id")
      .map((c) => c.args[1]);
    assertEquals(orgEqs.length > 0, true);
    assertEquals(orgEqs.every((o) => o === ORG), true);
    assertEquals(calls.some((c) => JSON.stringify(c.args).includes(OTHER_ORG)), false);
  }
});

Deno.test("run-of-show-ops: a body org_id cannot unlock a row in an org the caller is not in", async () => {
  const { deps, calls } = setup({
    memberships: [
      { when: { org_id: ORG }, data: null },
      { when: { org_id: OTHER_ORG }, data: { role: "admin" } },
    ],
  });
  const res = await handle(create({ org_id: OTHER_ORG }), deps);
  assertEquals(res.status, 403);
  assertEquals(wrote(calls), false);
});

// --- org settings: run_of_show_share_links and run_of_show_defaults ---

Deno.test("run-of-show-ops: share links off for the org gives 403 share_links_disabled, nothing written", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_share_links: [{ org_id: ORG, value: false }] }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "share_links_disabled" });
  assertEquals(wrote(calls), false);
  // The setting is read for the sheet's org, after the role and entitlement gates.
  assertEquals(calls.some((c) => c.table === "app_settings" && c.method === "eq" && c.args[1] === "run_of_show_share_links"), true);
  assertEquals(calls.some((c) => c.table === "rpc:is_feature_enabled"), true);
});

Deno.test("run-of-show-ops: a platform default false also disables share links", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_share_links: [{ org_id: null, value: false }] }),
  });
  const res = await handle(create({ expires_on: "2026-07-10" }), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "share_links_disabled" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: an org row true wins over a platform default false", async () => {
  const { deps } = setup({
    settings: settingsSeed({
      run_of_show_share_links: [{ org_id: null, value: false }, { org_id: ORG, value: true }],
    }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
});

Deno.test("run-of-show-ops: share links off is not checked before the role gate", async () => {
  const { deps, calls } = setup({
    role: "artist",
    settings: settingsSeed({ run_of_show_share_links: [{ org_id: ORG, value: false }] }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 403);
  assertEquals((await res.json()).error === "share_links_disabled", false);
  assertEquals(tableCalls(calls, "app_settings").length, 0);
});

Deno.test("run-of-show-ops: link_revoke still works while share links are off", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_share_links: [{ org_id: ORG, value: false }] }),
  });
  const res = await handle(revoke(), deps);
  assertEquals(res.status, 200);
  assertEquals(updateCall(calls) !== undefined, true);
});

Deno.test("run-of-show-ops: the org's week_after default ends the link 7 days after the show date", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_defaults: [{ org_id: ORG, value: { item_seconds: 300, share_expiry: "week_after" } }] }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  // Show date 2026-06-20 + 7 = 2026-06-27, 24:00 CEST = 22:00Z.
  assertEquals(insertPayload(calls).expires_at, "2026-06-27T22:00:00.000Z");
});

Deno.test("run-of-show-ops: the org's show_day default ends the link on the show date", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_defaults: [{ org_id: null, value: { share_expiry: "show_day" } }] }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).expires_at, "2026-06-20T22:00:00.000Z");
});

Deno.test("run-of-show-ops: a bad stored default falls back to the day after the show date", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_defaults: [{ org_id: ORG, value: { share_expiry: "month_after" } }] }),
  });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).expires_at, "2026-06-21T22:00:00.000Z");
});

Deno.test("run-of-show-ops: an explicit expires_on wins over the org default", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_defaults: [{ org_id: ORG, value: { share_expiry: "week_after" } }] }),
  });
  const res = await handle(create({ expires_on: "2026-07-10" }), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).expires_at, "2026-07-10T22:00:00.000Z");
});

Deno.test("run-of-show-ops: a settings read error gives 500 lookup_failed, nothing written", async () => {
  const { deps, calls } = setup({ settings: settingsSeed({}, { message: "boom" }) });
  const res = await handle(create(), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: "lookup_failed" });
  assertEquals(wrote(calls), false);
});
