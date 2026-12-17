import { assertEquals } from "../_shared/test-asserts.ts";
import { makeFakeDeps, makeRequest, type FakeDepsOptions, type RecordedCall, type TableSeed } from "../_shared/testing.ts";
import { handle } from "./index.ts";
import { hashShareToken } from "../_shared/shareLinks.ts";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const SHEET = "33333333-3333-4333-8333-333333333333";
const SHOW_DATE = "44444444-4444-4444-8444-444444444444";
const LINK = "55555555-5555-4555-8555-555555555555";
const USER = "66666666-6666-4666-8666-666666666666";

// The fake's default clock: 2026-06-01T12:00Z (14:00 Berlin, June 1).
const AUTH = { Authorization: "Bearer user-jwt" };

type Role = "admin" | "producer" | "artist" | null;

const SHEET_COLUMNS = [
  { key: "cue", label: "Cue", width: 120, visible: true },
  { key: "crew", label: "Crew only", width: 200, visible: false },
  { key: "artists_note", label: "Notes", width: 140, visible: true },
];
const SHEET_BUILTIN = { duration: { visible: false }, artists: { visible: true } };

interface LinkRowSeed { org_id: string; sheet_id: string; revoked_at: string | null; expires_at: string; kind: string }

/**
 * Share link table seed: active-link list for the count, the link row lookup (revoke and
 * update), the update answer, and the insert answer (echoes nothing of the payload).
 */
function linkSeed(opts: {
  active?: number;
  linkOrg?: string | null;
  link?: Partial<LinkRowSeed>;
  insertError?: unknown;
  updateError?: unknown;
  updated?: Record<string, unknown> | null;
} = {}): TableSeed {
  const active = Array.from({ length: opts.active ?? 0 }, (_, i) => ({ id: `l${i}` }));
  const row: LinkRowSeed = {
    org_id: opts.linkOrg ?? ORG,
    sheet_id: SHEET,
    revoked_at: null,
    expires_at: "2026-06-21T22:00:00+00:00",
    kind: "sheet",
    ...opts.link,
  };
  return [
    { when: { sheet_id: SHEET, __write: false }, data: active },
    { when: { id: LINK, __write: false }, data: opts.linkOrg === null ? null : row },
    {
      when: { id: LINK, __write: true },
      data: opts.updateError ? null : opts.updated === undefined
        ? { id: LINK, name: "Lighting desk", columns: ["title", "cue"], kind: "sheet", expires_at: row.expires_at }
        : opts.updated,
      error: opts.updateError ?? null,
    },
    {
      when: { __write: true },
      data: opts.insertError ? null : {
        id: LINK,
        name: "Lighting desk",
        columns: ["title", "time", "cue"],
        kind: "sheet",
        expires_at: "2026-06-21T22:00:00+00:00",
      },
      error: opts.insertError ?? null,
    },
  ];
}

function setup(opts: {
  role?: Role;
  sampleKind?: string | null;
  capability?: boolean;
  feature?: boolean;
  sheet?: { org_id: string; show_date_id: string; columns?: unknown; builtin_columns?: unknown } | null;
  showDate?: string;
  links?: TableSeed;
  /** org_memberships seed override (cross-org cases). */
  memberships?: TableSeed;
  authUser?: { id: string } | null;
  superAdmin?: boolean;
  /** app_settings seed (run_of_show_share_links, run_of_show_defaults). Absent: no rows. */
  settings?: TableSeed;
  /** show_date_time_zone answer (the date's venue zone). Absent: unseeded (Berlin). */
  zone?: { data: unknown; error: unknown };
} = {}) {
  const role = opts.role === undefined ? "admin" : opts.role;
  const rpcs: FakeDepsOptions["rpcs"] = {
    is_capability_enabled: { data: opts.capability ?? false, error: null },
    is_feature_enabled: { data: opts.feature ?? true, error: null },
    ...(opts.zone ? { show_date_time_zone: opts.zone } : {}),
  };
  return makeFakeDeps({
    authUser: opts.authUser === undefined ? { id: USER } : opts.authUser,
    tables: {
      run_of_show_sheets: {
        data: opts.sheet === undefined
          ? { org_id: ORG, show_date_id: SHOW_DATE, columns: SHEET_COLUMNS, builtin_columns: SHEET_BUILTIN }
          : opts.sheet,
        error: null,
      },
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
const update = (extra: Record<string, unknown> = {}, headers: Record<string, string> = AUTH) =>
  makeRequest({ headers, body: { action: "link_update", link_id: LINK, ...extra } });
const revoke = (extra: Record<string, unknown> = {}, headers: Record<string, string> = AUTH) =>
  makeRequest({ headers, body: { action: "link_revoke", link_id: LINK, ...extra } });

const wrote = (calls: RecordedCall[]) =>
  calls.some((c) => c.table === "run_of_show_share_links" && ["insert", "update", "upsert", "delete"].includes(c.method));
const insertPayload = (calls: RecordedCall[]) =>
  calls.find((c) => c.table === "run_of_show_share_links" && c.method === "insert")?.args[0] as Record<string, unknown>;
const hasTokenField = (v: unknown) => JSON.stringify(v).includes('"token"');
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

Deno.test("run-of-show-ops: admin creates a link with the Berlin end of the default day (an org with no zone set)", async () => {
  const { deps, calls } = setup();
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.ok, true);
  assertEquals(body.link.id, LINK);
  assertEquals(body.link.expires_at, "2026-06-21T22:00:00+00:00");
  // Show date 2026-06-20 → default day 2026-06-21 → 24:00 CEST = 22:00Z.
  const payload = insertPayload(calls);
  assertEquals(payload.sheet_id, SHEET);
  assertEquals(payload.expires_at, "2026-06-21T22:00:00.000Z");
  assertEquals(payload.created_by, USER);
  // org_id is never sent: the trigger derives it from the sheet.
  assertEquals("org_id" in payload, false);
  // Admins never reach the capability check.
  assertEquals(calls.some((c) => c.table === "rpc:is_capability_enabled"), false);
  // The show date was read for its date.
  assertEquals(calls.some((c) => c.table === "show_dates" && c.method === "eq" && c.args[1] === SHOW_DATE), true);
});

Deno.test("run-of-show-ops: a London date's link ends at London midnight of the default day", async () => {
  const { deps, calls } = setup({ zone: { data: "Europe/London", error: null } });
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  // Show date 2026-06-20 → default day 2026-06-21 → 24:00 BST = 23:00Z.
  assertEquals(insertPayload(calls).expires_at, "2026-06-21T23:00:00.000Z");
  const rpc = calls.find((c) => c.table === "rpc:show_date_time_zone");
  assertEquals(rpc?.args[0], { p_show_date: SHOW_DATE });
});

Deno.test("run-of-show-ops: a London date's explicit expires_on also ends at London midnight", async () => {
  const { deps, calls } = setup({ zone: { data: "Europe/London", error: null } });
  const res = await handle(create({ expires_on: "2026-07-10" }), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).expires_at, "2026-07-10T23:00:00.000Z");
});

Deno.test("run-of-show-ops: a failed zone lookup gives 500 lookup_failed, nothing written", async () => {
  const { deps, calls } = setup({ zone: { data: null, error: { message: "boom" } } });
  const res = await handle(create(), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: "lookup_failed" });
  assertEquals(wrote(calls), false);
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

// --- hashed tokens, name, columns, kind (A2) ---

const HEX64 = /^[0-9a-f]{64}$/;

Deno.test("run-of-show-ops: create stores token_hash = hash of the returned token and no token field", async () => {
  const { deps, calls } = setup();
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(HEX64.test(body.link.token), true);
  const payload = insertPayload(calls);
  assertEquals("token" in payload, false);
  assertEquals(payload.token_hash, await hashShareToken(body.link.token));
  assertEquals(payload.token_hash === body.link.token, false);
  // The select after insert never asks for the token or its hash.
  const sel = calls.find((c) => c.table === "run_of_show_share_links" && c.method === "select" && String(c.args[0]).includes("expires_at") && String(c.args[0]).includes("kind"));
  assertEquals(String(sel?.args[0]).includes("token"), false);
});

Deno.test("run-of-show-ops: create answer carries the token, name, columns, kind", async () => {
  const { deps } = setup();
  const res = await handle(create({ name: "Lighting desk", columns: ["cue", "time"], kind: "sheet" }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(Object.keys(body.link).sort(), ["columns", "expires_at", "id", "kind", "name", "token"]);
  assertEquals(body.link.name, "Lighting desk");
  assertEquals(body.link.columns, ["title", "time", "cue"]);
  assertEquals(body.link.kind, "sheet");
});

Deno.test("run-of-show-ops: create sends name, normalized columns and kind sheet", async () => {
  const { deps, calls } = setup();
  const res = await handle(create({ name: "  Lighting desk ", columns: ["cue", "cue", "gone", "crew"] }), deps);
  assertEquals(res.status, 200);
  const payload = insertPayload(calls);
  assertEquals(payload.name, "Lighting desk");
  // title added, duplicates once, unknown key dropped, hidden-on-sheet key kept.
  assertEquals(payload.columns, ["title", "cue", "crew"]);
  assertEquals(payload.kind, "sheet");
  assertEquals("share_files" in payload, false);
});

Deno.test("run-of-show-ops: create with kind timer stores kind timer and columns title only", async () => {
  const links = linkSeed();
  (links as unknown as Array<{ when: Record<string, unknown>; data: unknown }>)[3].data = {
    id: LINK, name: null, columns: ["title"], kind: "timer", expires_at: "2026-06-21T22:00:00+00:00",
  };
  const { deps, calls } = setup({ links });
  const res = await handle(create({ kind: "timer" }), deps);
  assertEquals(res.status, 200);
  const payload = insertPayload(calls);
  assertEquals(payload.kind, "timer");
  assertEquals(payload.columns, ["title"]);
  const body = await res.json();
  assertEquals(body.link.kind, "timer");
  assertEquals(body.link.columns, ["title"]);
  assertEquals(Object.keys(body.link).sort(), ["columns", "expires_at", "id", "kind", "name", "token"]);
});

Deno.test("run-of-show-ops: create with kind timer and a columns field gives 400 invalid_columns before any read", async () => {
  for (const columns of [["cue"], [], ["title"]]) {
    const { deps, calls } = setup();
    const res = await handle(create({ kind: "timer", columns }), deps);
    assertEquals(res.status, 400, JSON.stringify(columns));
    assertEquals(await res.json(), { error: "invalid_columns" });
    assertEquals(wrote(calls), false);
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: create with kind sheet and no columns keeps the visible columns", async () => {
  const { deps, calls } = setup();
  const res = await handle(create({ kind: "sheet" }), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).kind, "sheet");
});

Deno.test("run-of-show-ops: timer links are refused with share links off and counted in the active limit", async () => {
  const off = setup({ settings: settingsSeed({ run_of_show_share_links: [{ org_id: ORG, value: false }] }) });
  const res1 = await handle(create({ kind: "timer" }), off.deps);
  assertEquals(res1.status, 403);
  assertEquals(await res1.json(), { error: "share_links_disabled" });
  assertEquals(wrote(off.calls), false);

  const full = setup({ links: linkSeed({ active: 10 }) });
  const res2 = await handle(create({ kind: "timer" }), full.deps);
  assertEquals(res2.status, 409);
  assertEquals(await res2.json(), { error: "too_many_links" });
  assertEquals(wrote(full.calls), false);
});

Deno.test("run-of-show-ops: create with kind bogus gives 400 invalid_kind", async () => {
  for (const kind of ["bogus", null, 1, ""]) {
    const { deps, calls } = setup();
    const res = await handle(create({ kind }), deps);
    assertEquals(res.status, 400, JSON.stringify(kind));
    assertEquals(await res.json(), { error: "invalid_kind" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: create with kind sheet is accepted", async () => {
  const { deps, calls } = setup();
  const res = await handle(create({ kind: "sheet" }), deps);
  assertEquals(res.status, 200);
  assertEquals(insertPayload(calls).kind, "sheet");
});

Deno.test("run-of-show-ops: columns omitted defaults to the sheet's visible keys without artists", async () => {
  const { deps, calls } = setup();
  const res = await handle(create(), deps);
  assertEquals(res.status, 200);
  // Length hidden, crew hidden, Artists visible on the sheet but never on a link.
  assertEquals(insertPayload(calls).columns, ["time", "title", "cue", "artists_note"]);
  assertEquals(insertPayload(calls).name, null);
});

Deno.test("run-of-show-ops: columns with artists gives 400 invalid_columns", async () => {
  for (const columns of [["title", "artists"], "title", [1], Array.from({ length: 17 }, () => "cue"), null]) {
    const { deps, calls } = setup();
    const res = await handle(create({ columns }), deps);
    assertEquals(res.status, 400, JSON.stringify(columns));
    assertEquals(await res.json(), { error: "invalid_columns" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: name trimmed, blank stored as null, 61 characters gives 400 invalid_name", async () => {
  for (const [name, stored] of [["  Desk  ", "Desk"], ["   ", null], ["", null], [null, null], ["x".repeat(60), "x".repeat(60)]]) {
    const { deps, calls } = setup();
    const res = await handle(create({ name }), deps);
    assertEquals(res.status, 200, JSON.stringify(name));
    assertEquals(insertPayload(calls).name, stored);
  }
  for (const name of ["x".repeat(61), ` ${"x".repeat(61)} `]) {
    const { deps, calls } = setup();
    const res = await handle(create({ name }), deps);
    assertEquals(res.status, 400);
    assertEquals(await res.json(), { error: "invalid_name" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
  const { deps } = setup();
  const res = await handle(create({ name: 42 }), deps);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: "bad_request" });
});

Deno.test("run-of-show-ops: share_files true gives 400 bad_request, false is accepted", async () => {
  for (const share_files of [true, "yes"]) {
    const { deps, calls } = setup();
    const res = await handle(create({ share_files }), deps);
    assertEquals(res.status, 400);
    assertEquals(await res.json(), { error: "bad_request" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
  const { deps } = setup();
  const res = await handle(create({ share_files: false }), deps);
  assertEquals(res.status, 200);
});

// --- link_update ---

Deno.test("run-of-show-ops: update changes name and columns of a live link and answers without a token", async () => {
  const { deps, calls } = setup();
  const res = await handle(update({ name: " Lighting desk ", columns: ["cue", "crew", "gone"] }), deps);
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body, {
    ok: true,
    link: { id: LINK, name: "Lighting desk", columns: ["title", "cue"], kind: "sheet", expires_at: "2026-06-21T22:00:00+00:00" },
  });
  assertEquals(hasTokenField(body), false);
  const upd = updateCall(calls)!;
  assertEquals(upd.args[0], { name: "Lighting desk", columns: ["title", "cue", "crew"] });
  // Scoped to the row's org and to a still-live link.
  const after = calls.slice(calls.indexOf(upd));
  assertEquals(after.some((c) => c.method === "eq" && c.args[0] === "org_id" && c.args[1] === ORG), true);
  assertEquals(after.some((c) => c.method === "is" && c.args[0] === "revoked_at" && c.args[1] === null), true);
  assertEquals(after.some((c) => c.method === "gt" && c.args[0] === "expires_at"), true);
  const sel = after.find((c) => c.method === "select");
  assertEquals(String(sel?.args[0]).includes("token"), false);
  // The sheet's columns were read, scoped to the link's org.
  assertEquals(tableCalls(calls, "run_of_show_sheets").some((c) => c.method === "eq" && c.args[0] === "org_id" && c.args[1] === ORG), true);
});

Deno.test("run-of-show-ops: update with only a name does not read the sheet; blank name clears it", async () => {
  const { deps, calls } = setup();
  const res = await handle(update({ name: "   " }), deps);
  assertEquals(res.status, 200);
  assertEquals(updateCall(calls)!.args[0], { name: null });
  assertEquals(tableCalls(calls, "run_of_show_sheets").length, 0);
});

Deno.test("run-of-show-ops: update never changes expiry", async () => {
  const { deps, calls } = setup();
  const res = await handle(update({ columns: ["cue"], expires_on: "2026-07-10" }), deps);
  assertEquals(res.status, 200);
  assertEquals(updateCall(calls)!.args[0], { columns: ["title", "cue"] });
});

Deno.test("run-of-show-ops: update with any kind, even sheet, gives 400 invalid_kind", async () => {
  for (const kind of ["sheet", "timer", "bogus"]) {
    const { deps, calls } = setup();
    const res = await handle(update({ name: "Desk", kind }), deps);
    assertEquals(res.status, 400);
    assertEquals(await res.json(), { error: "invalid_kind" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: update with columns on a timer link gives 400 invalid_columns, nothing written", async () => {
  const { deps, calls } = setup({ links: linkSeed({ link: { kind: "timer" } }) });
  const res = await handle(update({ columns: ["cue"] }), deps);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { error: "invalid_columns" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update with a name on a timer link works", async () => {
  const { deps, calls } = setup({
    links: linkSeed({
      link: { kind: "timer" },
      updated: { id: LINK, name: "Stage", columns: ["title"], kind: "timer", expires_at: "2026-06-21T22:00:00+00:00" },
    }),
  });
  const res = await handle(update({ name: "Stage" }), deps);
  assertEquals(res.status, 200);
  assertEquals(updateCall(calls)!.args[0], { name: "Stage" });
  assertEquals((await res.json()).link.kind, "timer");
});

Deno.test("run-of-show-ops: update with no field gives 400 bad_request", async () => {
  for (const extra of [{}, { link_id: "nope", name: "x" }]) {
    const { deps, calls } = setup();
    const res = await handle(update(extra), deps);
    assertEquals(res.status, 400, JSON.stringify(extra));
    assertEquals(await res.json(), { error: "bad_request" });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: update refuses bad name, columns and share_files before any read", async () => {
  for (const [extra, error] of [
    [{ name: "x".repeat(61) }, "invalid_name"],
    [{ columns: ["artists"] }, "invalid_columns"],
    [{ columns: Array.from({ length: 17 }, () => "cue") }, "invalid_columns"],
    [{ share_files: true }, "bad_request"],
  ] as const) {
    const { deps, calls } = setup();
    const res = await handle(update(extra), deps);
    assertEquals(res.status, 400, JSON.stringify(extra));
    assertEquals(await res.json(), { error });
    assertEquals(calls.filter((c) => c.method === "from").length, 0);
  }
});

Deno.test("run-of-show-ops: update with share_files false alone is accepted", async () => {
  const { deps, calls } = setup();
  const res = await handle(update({ share_files: false }), deps);
  assertEquals(res.status, 200);
  assertEquals(updateCall(calls)!.args[0], { share_files: false });
});

Deno.test("run-of-show-ops: update of a revoked or expired link gives 409 link_inactive, nothing written", async () => {
  for (const link of [{ revoked_at: "2026-05-30T10:00:00+00:00" }, { expires_at: "2026-06-01T12:00:00+00:00" }, { expires_at: "2026-05-01T22:00:00+00:00" }]) {
    const { deps, calls } = setup({ links: linkSeed({ link }) });
    const res = await handle(update({ name: "Desk" }), deps);
    assertEquals(res.status, 409, JSON.stringify(link));
    assertEquals(await res.json(), { error: "link_inactive" });
    assertEquals(wrote(calls), false);
  }
});

Deno.test("run-of-show-ops: update racing a revoke (no row updated) gives 409 link_inactive", async () => {
  const { deps } = setup({ links: linkSeed({ updated: null }) });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 409);
  assertEquals(await res.json(), { error: "link_inactive" });
});

Deno.test("run-of-show-ops: update of an unknown link gives 404 not_found", async () => {
  const { deps, calls } = setup({ links: linkSeed({ linkOrg: null }) });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 404);
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update takes the org from the link row, a body org_id is ignored", async () => {
  const { deps, calls } = setup({
    memberships: [
      { when: { org_id: ORG }, data: { role: "admin" } },
      { when: { org_id: OTHER_ORG }, data: null },
    ],
  });
  const res = await handle(update({ name: "Desk", org_id: OTHER_ORG }), deps);
  assertEquals(res.status, 200);
  assertEquals(calls.some((c) => JSON.stringify(c.args).includes(OTHER_ORG)), false);
});

Deno.test("run-of-show-ops: update gives 401 before any lookup", async () => {
  for (const authUser of [undefined, null]) {
    const { deps, calls } = setup({ authUser });
    const res = await handle(authUser === undefined ? update({ name: "Desk" }, {}) : update({ name: "Desk" }), deps);
    assertEquals(res.status, 401);
    assertEquals(tableCalls(calls, "run_of_show_share_links").length, 0);
  }
});

Deno.test("run-of-show-ops: update by a producer without the capability gives 403", async () => {
  const { deps, calls } = setup({ role: "producer", capability: false });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "capability_disabled" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update by a producer with the capability passes", async () => {
  const { deps, calls } = setup({ role: "producer", capability: true });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 200);
  assertEquals(wrote(calls), true);
});

Deno.test("run-of-show-ops: update by an admin of another org gives 403", async () => {
  const { deps, calls } = setup({
    memberships: [
      { when: { org_id: ORG }, data: null },
      { data: { role: "admin" } },
    ],
  });
  const res = await handle(update({ name: "Desk", org_id: OTHER_ORG }), deps);
  assertEquals(res.status, 403);
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update on a sample org gives 403 sample_read_only", async () => {
  const { deps, calls } = setup({ sampleKind: "production" });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "sample_read_only" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update with share links off gives 403 share_links_disabled", async () => {
  const { deps, calls } = setup({
    settings: settingsSeed({ run_of_show_share_links: [{ org_id: ORG, value: false }] }),
  });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "share_links_disabled" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: update with the entitlement off gives 403 feature_disabled", async () => {
  const { deps, calls } = setup({ feature: false });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 403);
  assertEquals(await res.json(), { error: "feature_disabled" });
  assertEquals(wrote(calls), false);
});

Deno.test("run-of-show-ops: an update write error gives 500 with a generic body", async () => {
  const { deps } = setup({ links: linkSeed({ updateError: { message: "boom" } }) });
  const res = await handle(update({ name: "Desk" }), deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { error: "write_failed" });
});

// --- logging ---

Deno.test("run-of-show-ops: no console line contains the token or its hash", async () => {
  const fixed = 0x5a;
  const token = fixed.toString(16).repeat(32);
  const hash = await hashShareToken(token);
  const lines: string[] = [];
  const orig = { error: console.error, log: console.log, warn: console.warn, info: console.info };
  const spy = (...args: unknown[]) => { lines.push(args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ")); };
  // Pin the random bytes so the token (never in the answer on failure) is known.
  const rng = crypto as unknown as { getRandomValues: (arr: Uint8Array) => Uint8Array };
  const origRandom = rng.getRandomValues;
  console.error = spy; console.log = spy; console.warn = spy; console.info = spy;
  rng.getRandomValues = (arr: Uint8Array) => arr.fill(fixed);
  try {
    const { deps, calls } = setup({ links: linkSeed({ insertError: { message: "duplicate key value violates unique constraint" } }) });
    const res = await handle(create({ name: "Desk" }), deps);
    assertEquals(res.status, 500);
    assertEquals(insertPayload(calls).token_hash, hash);
  } finally {
    Object.assign(console, orig);
    rng.getRandomValues = origRandom;
  }
  assertEquals(lines.length > 0, true);
  assertEquals(lines.some((l) => l.includes(token) || l.includes(hash)), false);
});
