import { assertEquals } from "../_shared/test-asserts.ts";
import { bindFakeRpc, makeFakeDeps, makeRequest, type RecordedCall, setFakeRpc } from "../_shared/testing.ts";
import { handle } from "./index.ts";
import { hashShareToken } from "../_shared/shareLinks.ts";

const ORG = "11111111-1111-4111-8111-111111111111";
const SHEET = "33333333-3333-4333-8333-333333333333";
const SHOW_DATE = "44444444-4444-4444-8444-444444444444";
const SHOW = "77777777-7777-4777-8777-777777777777";
const TOKEN = "ab".repeat(32);
/** The table holds only this; the fake answers a lookup by token_hash and nothing else. */
const TOKEN_HASH = await hashShareToken(TOKEN);
const IP = "203.0.113.9";

// The fake's default clock: 2026-06-01T12:00Z.
const FUTURE = "2026-06-21T22:00:00+00:00";
const PAST = "2026-05-01T22:00:00+00:00";

interface Setup {
  link?: { revoked_at?: string | null; expires_at?: string; kind?: string; columns?: unknown } | null;
  runOfShow?: boolean | "error";
  languagePackages?: boolean;
  throttle?: boolean | "error" | "null";
  /** A fixed-window counter per bucket that honours p_limit; wins over `throttle`. */
  counter?: Map<string, number>;
  /** The run_of_show_live row for the sheet; absent means no row (idle), "error" a read error. */
  live?: Record<string, unknown> | "error";
  org?: "missing" | "suspended";
  sheetUpdatedAt?: string;
  showDateUpdatedAt?: string;
  showUpdatedAt?: string;
  sheet?: boolean;
  showDate?: boolean;
  /** Effective run_of_show_share_links: an org row, a platform default row, or a read error. */
  shareLinks?: { org?: unknown; platform?: unknown } | "error";
  /** show_date_time_zone's answer, or an RPC error. */
  zone?: string | "error";
  /** The fake clock; default 2026-06-01T12:00Z. */
  now?: Date;
  durationMinutes?: number | null;
}

const ROW_IDS = ["66666666-6666-4666-8666-000000000000", "66666666-6666-4666-8666-000000000001", "66666666-6666-4666-8666-000000000002", "66666666-6666-4666-8666-000000000003"];
const ROWS = [
  { id: ROW_IDS[0], position: 0, kind: "section", title: "Act one", duration_seconds: null, cells: {} },
  { id: ROW_IDS[1], position: 1, kind: "item", title: "Opening", duration_seconds: 300, timed: false, cells: { cue: "Q1", crew: "hidden", light: 3 } },
  { id: ROW_IDS[2], position: 2, kind: "note", title: "<b>Doors</b>", duration_seconds: null, cells: { light: "blue" } },
  { id: ROW_IDS[3], position: 3, kind: "item", title: "Speech", duration_seconds: 600, timed: true, cells: { cue: "Q2" } },
];

function setup(o: Setup = {}) {
  const link = o.link === null ? null : {
    org_id: ORG,
    sheet_id: SHEET,
    expires_at: o.link?.expires_at ?? FUTURE,
    revoked_at: o.link?.revoked_at ?? null,
    kind: o.link?.kind ?? "sheet",
    // Every key visible on the sheet below (plus the hidden crew column, which stays hidden).
    columns: o.link?.columns ?? ["title", "duration", "cue", "light", "crew"],
  };
  const fake = makeFakeDeps({
    ...(o.now ? { now: o.now } : {}),
    envVars: { SUPABASE_SERVICE_ROLE_KEY: "service-key" },
    tables: {
      run_of_show_share_links: [{ when: { token_hash: TOKEN_HASH }, data: link }, { data: null }],
      run_of_show_sheets: [{
        when: { id: SHEET },
        data: o.sheet === false ? null : {
          updated_at: o.sheetUpdatedAt ?? "2026-06-01T10:00:00+00:00",
          show_date_id: SHOW_DATE,
          columns: [
            { key: "cue", label: "Cue", width: 120, visible: true },
            { key: "crew", label: "Crew only", width: 200, visible: false },
            { key: "light", label: "Light", width: 140, visible: true },
          ],
          builtin_columns: { title: { label: "Cue name" }, time: { visible: false }, artists: { visible: true } },
          column_order: ["light", "title"],
        },
      }],
      show_dates: [{
        when: { id: SHOW_DATE },
        data: o.showDate === false ? null : {
          date: "2026-06-20",
          venue: "Main hall",
          session_1: "19:30:00",
          session_2: null,
          session_3: null,
          duration_minutes: o.durationMinutes === undefined ? 135 : o.durationMinutes,
          updated_at: o.showDateUpdatedAt ?? "2026-05-01T10:00:00+00:00",
          show_id: SHOW,
        },
      }],
      shows: [{
        when: { id: SHOW },
        data: { program: "Gala", sub_program: null, updated_at: o.showUpdatedAt ?? "2026-04-01T10:00:00+00:00" },
      }],
      organizations: [{ when: { id: ORG }, data: o.org === "missing" ? null : { org_kind: "staffing", status: o.org ?? "active" } }],
      run_of_show_rows: [{ when: { sheet_id: SHEET }, data: ROWS }],
      run_of_show_live: o.live === "error"
        ? { data: null, error: { message: "boom" } }
        : [{ when: { sheet_id: SHEET, org_id: ORG }, data: o.live ?? null }],
      app_settings: o.shareLinks === "error"
        ? { data: null, error: { message: "boom" } }
        : [{
          when: { key: "run_of_show_share_links" },
          data: [
            ...(o.shareLinks?.platform !== undefined ? [{ org_id: null, value: o.shareLinks.platform }] : []),
            ...(o.shareLinks?.org !== undefined ? [{ org_id: ORG, value: o.shareLinks.org }] : []),
          ],
        }],
    },
  });
  const original = bindFakeRpc(fake.client);
  setFakeRpc(fake.client, (name, params) => {
    const recorded = original(name, params);
    if (name === "is_feature_enabled") {
      const feature = (params as { _feature: string })._feature;
      if (feature === "run_of_show") {
        const v = o.runOfShow ?? true;
        return recorded.then(() => v === "error" ? { data: null, error: { message: "boom" } } : { data: v, error: null });
      }
      if (feature === "language_packages") return recorded.then(() => ({ data: o.languagePackages ?? false, error: null }));
    }
    if (name === "show_date_time_zone") {
      const z = o.zone ?? "Europe/Vienna";
      return recorded.then(() => z === "error" ? { data: null, error: { message: "boom" } } : { data: z, error: null });
    }
    if (name === "claim_public_link_slot" && o.counter) {
      const { p_bucket, p_limit } = params as { p_bucket: string; p_limit: number };
      const n = (o.counter.get(p_bucket) ?? 0) + 1;
      o.counter.set(p_bucket, n);
      return recorded.then(() => ({ data: n <= p_limit, error: null }));
    }
    if (name === "claim_public_link_slot") {
      const v = o.throttle ?? true;
      if (v === "null") return recorded.then(() => ({ data: null, error: null }));
      return recorded.then(() => v === "error" ? { data: null, error: { message: "boom" } } : { data: v, error: null });
    }
    return recorded;
  });
  return fake;
}

function get(token: string | null = TOKEN, headers: Record<string, string> = {}) {
  const url = token === null
    ? "http://localhost/run-of-show-view"
    : `http://localhost/run-of-show-view?token=${encodeURIComponent(token)}`;
  return makeRequest({ method: "GET", url, headers: { "x-forwarded-for": `${IP}, 10.0.0.1`, ...headers } });
}

const tablesRead = (calls: RecordedCall[]) => new Set(calls.filter((c) => c.method === "from").map((c) => c.table));

async function liveEtag(o: Setup = {}): Promise<string> {
  const { deps } = setup(o);
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  return res.headers.get("ETag")!;
}

Deno.test("OPTIONS answers the preflight", async () => {
  const { deps } = setup();
  const res = await handle(makeRequest({ method: "OPTIONS" }), deps);
  assertEquals(res.status, 204);
});

Deno.test("POST gives 405 with no-store", async () => {
  const { deps } = setup();
  const res = await handle(makeRequest({ method: "POST", body: { token: TOKEN } }), deps);
  assertEquals(res.status, 405);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(res.headers.get("Allow"), "GET, OPTIONS");
  await res.body?.cancel();
});

Deno.test("missing token gives 400 bad_request", async () => {
  const { deps } = setup();
  const res = await handle(get(null), deps);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { ok: false, reason: "bad_request" });
});

for (const bad of ["abc", "AB".repeat(32), "g".repeat(64), "a".repeat(65), " " + "a".repeat(63)]) {
  Deno.test(`malformed token ${JSON.stringify(bad.slice(0, 6))}... gives 404 with no table read`, async () => {
    const { deps, calls } = setup();
    const res = await handle(get(bad), deps);
    assertEquals(res.status, 404);
    assertEquals(await res.json(), { ok: false, reason: "not_found" });
    assertEquals(res.headers.get("Cache-Control"), "no-store");
    assertEquals(tablesRead(calls).size, 0);
  });
}

Deno.test("unknown token gives 404 not_found", async () => {
  const { deps } = setup({ link: null });
  const res = await handle(get(), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { ok: false, reason: "not_found" });
  assertEquals(res.headers.get("Cache-Control"), "no-store");
});

Deno.test("revoked link gives 410 revoked", async () => {
  const { deps } = setup({ link: { revoked_at: "2026-06-01T11:00:00+00:00" } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 410);
  assertEquals(await res.json(), { ok: false, reason: "revoked" });
  assertEquals(res.headers.get("Cache-Control"), "no-store");
});

Deno.test("expired link gives 410 expired (also exactly at expires_at)", async () => {
  for (const expires_at of [PAST, "2026-06-01T12:00:00.000Z"]) {
    const { deps } = setup({ link: { expires_at } });
    const res = await handle(get(), deps);
    assertEquals(res.status, 410);
    assertEquals(await res.json(), { ok: false, reason: "expired" });
  }
});

Deno.test("entitlement off or erroring gives 410 revoked", async () => {
  for (const runOfShow of [false, "error"] as const) {
    const { deps, calls } = setup({ runOfShow });
    const res = await handle(get(), deps);
    assertEquals(res.status, 410);
    assertEquals(await res.json(), { ok: false, reason: "revoked" });
    assertEquals(tablesRead(calls).has("run_of_show_sheets"), false);
  }
});

Deno.test("revoked, expired and entitlement-off links never answer 304", async () => {
  const etag = await liveEtag();
  const cases: Setup[] = [
    { link: { revoked_at: "2026-06-01T11:00:00+00:00" } },
    { link: { expires_at: PAST } },
    { runOfShow: false },
    { shareLinks: { org: false } },
    { link: null },
  ];
  for (const c of cases) {
    for (const inm of [etag, "*"]) {
      const { deps } = setup(c);
      const res = await handle(get(TOKEN, { "If-None-Match": inm }), deps);
      assertEquals(res.status === 304, false);
      assertEquals(res.status === 404 || res.status === 410, true);
      const body = await res.json();
      assertEquals(body.ok, false);
      assertEquals("snapshot" in body, false);
    }
  }
});

Deno.test("live link answers 200 with the curated snapshot and cache headers", async () => {
  const { deps } = setup({ languagePackages: true });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Cache-Control"), "private, max-age=15");
  assertEquals(/^W\/"[0-9a-f]{32}"$/.test(res.headers.get("ETag") ?? ""), true);
  assertEquals(res.headers.get("Access-Control-Expose-Headers"), "ETag");
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await res.json(), {
    ok: true,
    snapshot: {
      kind: "sheet",
      show: { program: "Gala", subProgram: null },
      date: "2026-06-20",
      timeZone: "Europe/Vienna",
      venue: "Main hall",
      // Time is hidden on this sheet, so its session starts stay on the server.
      sessions: [],
      columns: [
        { key: "light", kind: "cell", label: "Light", width: 140 },
        { key: "duration", kind: "duration", label: null, width: 96 },
        { key: "title", kind: "title", label: "Cue name", width: 288 },
        { key: "cue", kind: "cell", label: "Cue", width: 120 },
      ],
      rows: [
        { position: 0, kind: "section", title: "Act one", durationSeconds: null, timed: true, cells: {} },
        { position: 1, kind: "item", title: "Opening", durationSeconds: 300, timed: false, cells: { cue: "Q1" } },
        { position: 2, kind: "note", title: "<b>Doors</b>", durationSeconds: null, timed: true, cells: { light: "blue" } },
        { position: 3, kind: "item", title: "Speech", durationSeconds: 600, timed: true, cells: { cue: "Q2" } },
      ],
      live: {
        state: "idle", currentPosition: null, currentStartedAt: null, pausedAt: null, pausedSeconds: null,
        showStartedAt: null, plannedStartAt: null, plannedEndAt: null, endedAt: null,
        serverNow: "2026-06-01T12:00:00.000Z",
      },
      updatedAt: "2026-06-01T10:00:00+00:00",
      orgKind: "staffing",
      allowGerman: true,
      dateFormat: { dateOrder: "dmy", clock: "h23" },
    },
  });
});

Deno.test("live link reads only allowed tables, scoped to the link's org, rows capped", async () => {
  const { deps, calls } = setup();
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const read = tablesRead(calls);
  for (const forbidden of ["run_of_show_row_artists", "artists", "bookings", "profiles", "run_of_show_live_log"]) {
    assertEquals(read.has(forbidden), false);
  }
  assertEquals([...read].sort(), [
    "app_settings", "organizations", "run_of_show_live", "run_of_show_rows", "run_of_show_share_links", "run_of_show_sheets",
    "show_dates", "shows",
  ]);
  for (const table of ["run_of_show_sheets", "show_dates", "shows", "run_of_show_rows", "run_of_show_live"]) {
    const scoped = calls.some((c) => c.table === table && c.method === "eq" && c.args[0] === "org_id" && c.args[1] === ORG);
    assertEquals(scoped, true, `${table} not scoped to the link's org`);
  }
  const limit = calls.find((c) => c.table === "run_of_show_rows" && c.method === "limit");
  assertEquals(limit?.args[0], 300);
  const rowSelect = calls.find((c) => c.table === "run_of_show_rows" && c.method === "select");
  assertEquals(rowSelect?.args[0], "id, position, kind, title, duration_seconds, timed, cells");
  const dateSelect = calls.find((c) => c.table === "show_dates" && c.method === "select");
  assertEquals(dateSelect?.args[0], "date, venue, session_1, session_2, session_3, duration_minutes, updated_at, show_id");
  const zone = calls.find((c) => c.table === "rpc:show_date_time_zone");
  assertEquals(zone?.args[0], { p_show_date: SHOW_DATE });
  const sheetSelect = calls.find((c) => c.table === "run_of_show_sheets" && c.method === "select");
  assertEquals(sheetSelect?.args[0], "updated_at, columns, builtin_columns, column_order, show_date_id");
});

Deno.test("If-None-Match with the current ETag gives 304, no body, rows never read", async () => {
  const etag = await liveEtag();
  for (const inm of [etag, etag.slice(2), `"nope", ${etag}`]) {
    const { deps, calls } = setup();
    const res = await handle(get(TOKEN, { "If-None-Match": inm }), deps);
    assertEquals(res.status, 304);
    assertEquals(await res.text(), "");
    assertEquals(res.headers.get("ETag"), etag);
    assertEquals(res.headers.get("Cache-Control"), "private, max-age=15");
    assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
    assertEquals(tablesRead(calls).has("run_of_show_rows"), false);
  }
});

Deno.test("a stale If-None-Match gives 200", async () => {
  const { deps } = setup();
  const res = await handle(get(TOKEN, { "If-None-Match": 'W/"00000000000000000000000000000000"' }), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
});

Deno.test("ETag changes with the sheet, show date or show updated_at, and only then", async () => {
  const base = await liveEtag();
  assertEquals(await liveEtag(), base);
  // A deleted row or a changed column bumps the sheet.
  assertEquals((await liveEtag({ sheetUpdatedAt: "2026-06-01T10:05:00+00:00" })) === base, false);
  // A moved session time bumps the show date.
  assertEquals((await liveEtag({ showDateUpdatedAt: "2026-06-01T10:05:00+00:00" })) === base, false);
  // A renamed show bumps the show.
  assertEquals((await liveEtag({ showUpdatedAt: "2026-06-01T10:05:00+00:00" })) === base, false);
  // German switched on changes the snapshot, so the ETag too.
  assertEquals((await liveEtag({ languagePackages: true })) === base, false);
});

Deno.test("missing sheet or show date gives 404 not_found", async () => {
  for (const o of [{ sheet: false }, { showDate: false }]) {
    const { deps } = setup(o);
    const res = await handle(get(), deps);
    assertEquals(res.status, 404);
    assertEquals(await res.json(), { ok: false, reason: "not_found" });
  }
});

Deno.test("throttle refusal gives 429 with Retry-After and no link read", async () => {
  const { deps, calls } = setup({ throttle: false });
  const res = await handle(get(), deps);
  assertEquals(res.status, 429);
  assertEquals(res.headers.get("Retry-After"), "60");
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), { ok: false, reason: "rate_limited" });
  assertEquals(tablesRead(calls).size, 0);
});

Deno.test("throttle RPC error fails open", async () => {
  const { deps } = setup({ throttle: "error" });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
});

Deno.test("bucket 1 is claimed per hashed IP: 1,500 per 60 seconds, raw IP never sent", async () => {
  const { deps, calls } = setup();
  const res = await handle(get(), deps);
  await res.body?.cancel();
  const claim = calls.find((c) => c.table === "rpc:claim_public_link_slot");
  const params = claim?.args[0] as { p_bucket: string; p_limit: number; p_window_seconds: number };
  assertEquals(params.p_limit, 1500);
  assertEquals(params.p_window_seconds, 60);
  assertEquals(/^ros-view:[0-9a-f]{64}$/.test(params.p_bucket), true);
  assertEquals(JSON.stringify(calls).includes(IP), false);
});

Deno.test("throttle runs before the token is checked", async () => {
  const { deps, calls } = setup({ throttle: false });
  const res = await handle(get("bad"), deps);
  assertEquals(res.status, 429);
  await res.body?.cancel();
  assertEquals(calls.some((c) => c.table === "rpc:claim_public_link_slot"), true);
});

Deno.test("throttle RPC returning no data and no error still fails open", async () => {
  const { deps } = setup({ throttle: "null" });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
});

Deno.test("suspended org answers 410 revoked, never 304, even with the live ETag", async () => {
  const etag = await liveEtag();
  const { deps } = setup({ org: "suspended" });
  const res = await handle(get(TOKEN, { "If-None-Match": etag }), deps);
  assertEquals(res.status, 410);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), { ok: false, reason: "revoked" });
});

Deno.test("missing org answers 404 not_found", async () => {
  const { deps } = setup({ org: "missing" });
  const res = await handle(get(), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { ok: false, reason: "not_found" });
});

// --- run_of_show_share_links switched off ---

Deno.test("share links off for the org answers exactly like a revoked link", async () => {
  const { deps, calls } = setup({ shareLinks: { org: false } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 410);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), { ok: false, reason: "revoked" });
  assertEquals(tablesRead(calls).has("run_of_show_sheets"), false);
  assertEquals(tablesRead(calls).has("run_of_show_rows"), false);
});

Deno.test("a platform default false also answers like a revoked link", async () => {
  const { deps } = setup({ shareLinks: { platform: false } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 410);
  assertEquals(await res.json(), { ok: false, reason: "revoked" });
});

Deno.test("an org row true wins over a platform default false", async () => {
  const { deps } = setup({ shareLinks: { platform: false, org: true } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
});

Deno.test("the share links setting is read for the link's org, after the entitlement", async () => {
  const { deps, calls } = setup({ shareLinks: { org: true } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const keyFilter = calls.find((c) => c.table === "app_settings" && c.method === "eq");
  assertEquals(keyFilter?.args, ["key", "run_of_show_share_links"]);
  const orgFilter = calls.find((c) => c.table === "app_settings" && c.method === "or");
  assertEquals(orgFilter?.args[0], `org_id.eq.${ORG},org_id.is.null`);
  // Entitlement off: the setting is never read.
  const off = setup({ runOfShow: false, shareLinks: { org: true } });
  await (await handle(get(), off.deps)).body?.cancel();
  assertEquals(tablesRead(off.calls).has("app_settings"), false);
});

Deno.test("a settings read error gives 500 and no snapshot", async () => {
  const { deps } = setup({ shareLinks: "error" });
  const res = await handle(get(), deps);
  assertEquals(res.status, 500);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), { ok: false, reason: "error" });
});

// --- hashed lookup, link kind, link columns (A2) ---

Deno.test("looks the link up by token_hash, never by token", async () => {
  const { deps, calls } = setup();
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  await res.body?.cancel();
  const linkCalls = calls.filter((c) => c.table === "run_of_show_share_links");
  const eqs = linkCalls.filter((c) => c.method === "eq");
  assertEquals(eqs.map((c) => c.args), [["token_hash", TOKEN_HASH]]);
  const sel = linkCalls.find((c) => c.method === "select");
  assertEquals(sel?.args[0], "org_id, sheet_id, expires_at, revoked_at, kind, columns");
  // The raw token never reaches a query.
  assertEquals(JSON.stringify(calls).includes(TOKEN), false);
});

Deno.test("a token whose hash is not stored gives 404 not_found", async () => {
  const { deps } = setup();
  const res = await handle(get("cd".repeat(32)), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { ok: false, reason: "not_found" });
});

Deno.test("a link of an unknown kind answers 404 not_found, charged to miss, never 304", async () => {
  const etag = await liveEtag();
  const { deps, calls } = setup({ link: { kind: "prompter" } });
  const res = await handle(get(TOKEN, { "If-None-Match": etag }), deps);
  assertEquals(res.status, 404);
  assertEquals(await res.json(), { ok: false, reason: "not_found" });
  assertEquals(tablesRead(calls).has("run_of_show_sheets"), false);
  assertEquals(prefixes(calls), ["ros-view", "ros-view-miss"]);
});

Deno.test("throttle still runs before hashing: a refused caller reads no link", async () => {
  const { deps, calls } = setup({ throttle: false });
  const res = await handle(get(), deps);
  assertEquals(res.status, 429);
  await res.body?.cancel();
  assertEquals(calls.findIndex((c) => c.table === "rpc:claim_public_link_slot"), 0);
  assertEquals(tablesRead(calls).has("run_of_show_share_links"), false);
});

Deno.test("the link's columns narrow the snapshot and its cells", async () => {
  const { deps } = setup({ link: { columns: ["title", "cue"] } });
  const res = await handle(get(), deps);
  assertEquals(res.status, 200);
  const { snapshot } = await res.json();
  assertEquals(snapshot.columns.map((c: { key: string }) => c.key), ["title", "cue"]);
  assertEquals(snapshot.rows[2].cells, {});
  assertEquals(snapshot.rows[1].cells, { cue: "Q1" });
});

Deno.test("the ETag changes when the link's columns change, not when their order does", async () => {
  const base = await liveEtag({ link: { columns: ["title", "cue", "light"] } });
  assertEquals(await liveEtag({ link: { columns: ["light", "cue", "title"] } }), base);
  assertEquals((await liveEtag({ link: { columns: ["title", "cue"] } })) === base, false);
});

Deno.test("no log line contains the token or its hash", async () => {
  const lines: string[] = [];
  const orig = { error: console.error, log: console.log, warn: console.warn, info: console.info };
  const spy = (...args: unknown[]) => { lines.push(args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ")); };
  console.error = spy; console.log = spy; console.warn = spy; console.info = spy;
  try {
    for (const o of [{}, { throttle: "error" as const }, { shareLinks: "error" as const }, { link: null }]) {
      const { deps } = setup(o);
      await (await handle(get(), deps)).body?.cancel();
    }
  } finally {
    Object.assign(console, orig);
  }
  assertEquals(lines.length > 0, true);
  assertEquals(lines.some((l) => l.includes(TOKEN) || l.includes(TOKEN_HASH)), false);
});

// --- throttle buckets (B2 Decision 9, 10) ---

const KEY = "service-key";
// The fake's clock is 2026-06-01T12:00Z.
const LIVE_ROW = {
  state: "live",
  current_row_id: "55555555-5555-4555-8555-555555555555",
  current_started_at: "2026-06-01T11:59:00+00:00",
  paused_at: null,
  paused_seconds: 0,
  show_started_at: "2026-06-01T11:30:00+00:00",
  planned_start_at: "2026-06-01T11:30:00+00:00",
  ended_at: null,
  last_activity_at: "2026-06-01T11:59:00+00:00",
  updated_at: "2026-06-01T11:59:00+00:00",
};
const ABANDONED_ROW = { ...LIVE_ROW, last_activity_at: "2026-05-31T23:00:00+00:00" };

const claims = (calls: RecordedCall[]) =>
  calls.filter((c) => c.table === "rpc:claim_public_link_slot").map((c) => c.args[0] as { p_bucket: string; p_limit: number });
const prefixes = (calls: RecordedCall[]) => claims(calls).map((c) => c.p_bucket.split(":")[0]);

/** Runs `n` requests against one deps and returns the statuses. */
async function poll(deps: Parameters<typeof handle>[1], n: number, token = TOKEN, ip = IP): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const res = await handle(get(token, { "cf-connecting-ip": ip }), deps);
    await res.body?.cancel();
    out.push(res.status);
  }
  return out;
}

Deno.test("bucket 1 runs before any table read: the 1,501st request from one IP is 429", async () => {
  const counter = new Map<string, number>();
  const { deps, calls } = setup({ counter, live: LIVE_ROW });
  const { throttleBucket } = await import("./snapshot.ts");
  counter.set(await throttleBucket(IP, KEY), 1499);
  const ok = await handle(get(TOKEN, { "cf-connecting-ip": IP }), deps);
  assertEquals(ok.status, 200);
  await ok.body?.cancel();
  const before = calls.length;
  const res = await handle(get(TOKEN, { "cf-connecting-ip": IP }), deps);
  assertEquals(res.status, 429);
  assertEquals(res.headers.get("Retry-After"), "60");
  await res.body?.cancel();
  const after = calls.slice(before);
  assertEquals(after.some((c) => c.table === "run_of_show_share_links"), false);
  assertEquals(prefixes(after), ["ros-view"]);
});

Deno.test("an unknown token is charged to miss; the 31st from one IP is 429", async () => {
  const counter = new Map<string, number>();
  const { deps, calls } = setup({ counter, link: null });
  const statuses = await poll(deps, 31);
  assertEquals(statuses.slice(0, 30).every((s) => s === 404), true);
  assertEquals(statuses[30], 429);
  assertEquals(prefixes(calls).filter((p) => p !== "ros-view").every((p) => p === "ros-view-miss"), true);
  assertEquals(prefixes(calls).includes("ros-view-live"), false);
  assertEquals(claims(calls).find((c) => c.p_bucket.startsWith("ros-view-miss:"))?.p_limit, 30);
});

Deno.test("malformed, unknown token, revoked, expired, entitlement off, sharing off and suspended org all charge miss", async () => {
  const cases: [Setup, string][] = [
    [{}, "a".repeat(10)],
    [{ link: null }, TOKEN],
    [{ link: { revoked_at: "2026-06-01T11:00:00+00:00" } }, TOKEN],
    [{ link: { expires_at: PAST } }, TOKEN],
    [{ runOfShow: false }, TOKEN],
    [{ shareLinks: { org: false } }, TOKEN],
    [{ org: "suspended" }, TOKEN],
  ];
  for (const [o, token] of cases) {
    const { deps, calls } = setup({ ...o, live: LIVE_ROW });
    const res = await handle(get(token), deps);
    await res.body?.cancel();
    assertEquals([404, 410].includes(res.status), true, JSON.stringify(o));
    assertEquals(prefixes(calls), ["ros-view", "ros-view-miss"], JSON.stringify(o));
  }
});

Deno.test("a refusal over the miss limit answers 429, not the refusal it would have been", async () => {
  const counter = new Map<string, number>();
  const { deps } = setup({ counter, link: { revoked_at: "2026-06-01T11:00:00+00:00" } });
  const statuses = await poll(deps, 31);
  assertEquals(statuses.slice(0, 30).every((s) => s === 410), true);
  assertEquals(statuses[30], 429);
});

Deno.test("unknown token and valid not-live token never get the live limit", async () => {
  // Unknown token: 429 on the 31st.
  const unknown = setup({ counter: new Map(), link: null });
  const u = await poll(unknown.deps, 31);
  assertEquals(u.indexOf(429), 30);
  assertEquals(prefixes(unknown.calls).includes("ros-view-live"), false);
  // Valid idle link: 429 on the 121st.
  const idle = setup({ counter: new Map(), live: { ...LIVE_ROW, state: "idle", current_row_id: null } });
  const i = await poll(idle.deps, 121);
  assertEquals(i.slice(0, 120).every((s) => s === 200), true);
  assertEquals(i[120], 429);
  assertEquals(prefixes(idle.calls).includes("ros-view-live"), false);
  // No live row at all reads as idle too.
  const none = setup({ counter: new Map() });
  const n = await poll(none.deps, 121);
  assertEquals(n[120], 429);
  assertEquals(prefixes(none.calls).includes("ros-view-live"), false);
});

Deno.test("a valid not-live link claims ip, link, token in that order", async () => {
  const { deps, calls } = setup({});
  await (await handle(get(), deps)).body?.cancel();
  assertEquals(prefixes(calls), ["ros-view", "ros-view-link", "ros-view-token"]);
  assertEquals(claims(calls).map((c) => c.p_limit), [1500, 120, 3000]);
});

Deno.test("a valid live link claims ip, live, token in that order; the 1,201st poll from one IP is 429", async () => {
  const one = setup({ live: LIVE_ROW });
  await (await handle(get(), one.deps)).body?.cancel();
  assertEquals(prefixes(one.calls), ["ros-view", "ros-view-live", "ros-view-token"]);
  assertEquals(claims(one.calls).map((c) => c.p_limit), [1500, 1200, 3000]);

  const { deps } = setup({ counter: new Map(), live: LIVE_ROW });
  const statuses = await poll(deps, 1201);
  assertEquals(statuses.slice(0, 1200).every((s) => s === 200), true);
  assertEquals(statuses[1200], 429);
});

Deno.test("a paused run counts as live", async () => {
  const { deps, calls } = setup({ live: { ...LIVE_ROW, state: "paused", paused_at: "2026-06-01T11:59:30+00:00" } });
  await (await handle(get(), deps)).body?.cancel();
  assertEquals(prefixes(calls), ["ros-view", "ros-view-live", "ros-view-token"]);
});

Deno.test("80 followers on one IP polling a live sheet get no 429", async () => {
  const { deps } = setup({ counter: new Map(), live: LIVE_ROW });
  // 80 clients x 12 polls (every 5 s for one minute) = 960 requests, some revalidating with the ETag.
  const first = await handle(get(TOKEN, { "cf-connecting-ip": IP }), deps);
  const etag = first.headers.get("ETag")!;
  await first.body?.cancel();
  const statuses: number[] = [first.status];
  for (let i = 1; i < 960; i++) {
    const headers: Record<string, string> = { "cf-connecting-ip": IP };
    if (i % 2 === 0) headers["If-None-Match"] = etag;
    const res = await handle(get(TOKEN, headers), deps);
    await res.body?.cancel();
    statuses.push(res.status);
  }
  assertEquals(statuses.length, 960);
  assertEquals(statuses.every((s) => s === 200 || s === 304), true);
});

Deno.test("per token across IPs: 3,001 polls over 3 IPs give exactly one 429, on the last", async () => {
  const { deps } = setup({ counter: new Map(), live: LIVE_ROW });
  const a = await poll(deps, 1000, TOKEN, "198.51.100.1");
  const b = await poll(deps, 1000, TOKEN, "198.51.100.2");
  const c = await poll(deps, 1001, TOKEN, "198.51.100.3");
  const all = [...a, ...b, ...c];
  assertEquals(all.filter((s) => s === 429).length, 1);
  assertEquals(all[3000], 429);
});

Deno.test("an abandoned run (last activity 13 h ago) is charged to link, not live", async () => {
  const { deps, calls } = setup({ live: ABANDONED_ROW });
  await (await handle(get(), deps)).body?.cancel();
  assertEquals(prefixes(calls), ["ros-view", "ros-view-link", "ros-view-token"]);
});

Deno.test("the live row is read by sheet and org after the access checks; a read error is 500", async () => {
  const { deps, calls } = setup({ live: LIVE_ROW });
  await (await handle(get(), deps)).body?.cancel();
  const eqs = calls.filter((c) => c.table === "run_of_show_live" && c.method === "eq").map((c) => c.args);
  assertEquals(eqs, [["sheet_id", SHEET], ["org_id", ORG]]);
  const sel = calls.find((c) => c.table === "run_of_show_live" && c.method === "select");
  assertEquals(
    sel?.args[0],
    "state, current_row_id, current_started_at, paused_at, paused_seconds, show_started_at, planned_start_at, ended_at, last_activity_at, updated_at",
  );
  const order = calls.map((c) => c.table);
  assertEquals(order.indexOf("organizations") < order.indexOf("run_of_show_live"), true);
  assertEquals(order.indexOf("run_of_show_live") < order.indexOf("run_of_show_sheets"), true);

  const err = setup({ live: "error" });
  const res = await handle(get(), err.deps);
  assertEquals(res.status, 500);
  assertEquals(await res.json(), { ok: false, reason: "error" });
  assertEquals(tablesRead(err.calls).has("run_of_show_sheets"), false);
});

Deno.test("a refusal in the token bucket reads no sheet", async () => {
  const { bucketKey } = await import("./throttle.ts");
  const counter = new Map<string, number>();
  const { deps, calls } = setup({ counter, live: LIVE_ROW });
  counter.set(await bucketKey("token", { ip: IP, tokenHash: TOKEN_HASH }, KEY), 3000);
  const res = await handle(get(TOKEN, { "cf-connecting-ip": IP }), deps);
  assertEquals(res.status, 429);
  await res.body?.cancel();
  assertEquals(tablesRead(calls).has("run_of_show_sheets"), false);
  assertEquals(prefixes(calls), ["ros-view", "ros-view-live", "ros-view-token"]);
});

Deno.test("no claimed key and no log line contains the token or its plain hash", async () => {
  const lines: string[] = [];
  const orig = { error: console.error, log: console.log, warn: console.warn, info: console.info };
  const spy = (...args: unknown[]) => { lines.push(args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ")); };
  console.error = spy; console.log = spy; console.warn = spy; console.info = spy;
  const keys: string[] = [];
  try {
    for (const o of [{}, { live: LIVE_ROW }, { link: null }, { throttle: "error" as const }, { live: "error" as const }]) {
      const { deps, calls } = setup(o as Setup);
      await (await handle(get(), deps)).body?.cancel();
      keys.push(...claims(calls).map((c) => c.p_bucket));
    }
  } finally {
    Object.assign(console, orig);
  }
  assertEquals(keys.length > 0, true);
  assertEquals(keys.some((k) => k.includes(TOKEN) || k.includes(TOKEN_HASH) || k.includes(IP)), false);
  assertEquals(lines.some((l) => l.includes(TOKEN) || l.includes(TOKEN_HASH)), false);
});

Deno.test("a 429 exposes Retry-After to the browser", async () => {
  const { deps } = setup({ throttle: false });
  const res = await handle(get(), deps);
  assertEquals(res.status, 429);
  await res.body?.cancel();
  const exposed = (res.headers.get("Access-Control-Expose-Headers") ?? "").split(",").map((h) => h.trim());
  assertEquals(exposed.includes("Retry-After"), true);
  assertEquals(res.headers.get("Retry-After"), "60");
});

Deno.test("a claim RPC error in any bucket fails open with 200", async () => {
  for (const live of [undefined, LIVE_ROW]) {
    const { deps } = setup({ throttle: "error", ...(live ? { live } : {}) });
    const res = await handle(get(), deps);
    assertEquals(res.status, 200);
    await res.body?.cancel();
  }
});

// --- live block, timer snapshot, ETag and caching (B2 Task 4) ---

const LIVE_ON_SPEECH = { ...LIVE_ROW, current_row_id: ROW_IDS[3] };
const LIVE_FIELDS = [
  "currentPosition", "currentStartedAt", "endedAt", "pausedAt", "pausedSeconds", "plannedEndAt", "plannedStartAt",
  "serverNow", "showStartedAt", "state",
];

async function body(o: Setup, headers: Record<string, string> = {}) {
  const { deps } = setup(o);
  const res = await handle(get(TOKEN, headers), deps);
  return { res, json: res.status === 200 ? await res.json() : (await res.body?.cancel(), null) };
}

Deno.test("a live sheet link carries the live block, the current row named by position", async () => {
  const { res, json } = await body({ live: LIVE_ON_SPEECH });
  assertEquals(res.status, 200);
  assertEquals(json.snapshot.kind, "sheet");
  assertEquals(json.snapshot.live, {
    state: "live",
    currentPosition: 3,
    currentStartedAt: LIVE_ROW.current_started_at,
    pausedAt: null,
    pausedSeconds: 0,
    showStartedAt: LIVE_ROW.show_started_at,
    plannedStartAt: LIVE_ROW.planned_start_at,
    // planned_start_at 11:30 + duration_minutes 135.
    plannedEndAt: "2026-06-01T13:45:00.000Z",
    endedAt: null,
    serverNow: "2026-06-01T12:00:00.000Z",
  });
  // No planned length: the timed total (Speech 600 s; Opening is left out of timing).
  const total = await body({ live: LIVE_ON_SPEECH, durationMinutes: null });
  assertEquals(total.json.snapshot.live.plannedEndAt, "2026-06-01T11:40:00.000Z");
});

Deno.test("a current row that is not in the snapshot gives a null position and no crash", async () => {
  const { res, json } = await body({ live: LIVE_ROW });
  assertEquals(res.status, 200);
  assertEquals(json.snapshot.live.state, "live");
  assertEquals(json.snapshot.live.currentPosition, null);
});

Deno.test("Time and Length hidden on the link: a live block with all seven timing fields null", async () => {
  const { json } = await body({ live: { ...LIVE_ON_SPEECH, state: "paused", paused_at: "2026-06-01T11:59:30+00:00", paused_seconds: 7 }, link: { columns: ["title", "cue"] } });
  const live = json.snapshot.live;
  for (const f of ["currentStartedAt", "pausedAt", "pausedSeconds", "plannedStartAt", "plannedEndAt", "showStartedAt", "endedAt"]) {
    assertEquals(live[f], null, f);
  }
  assertEquals(live.state, "paused");
  assertEquals(live.currentPosition, 3);
  // Nothing timed leaves the server anywhere in the body.
  const text = JSON.stringify(json);
  for (const t of ["11:30", "11:59", "13:45", "135", "600"]) assertEquals(text.includes(t), false, t);
});

Deno.test("guard: the response never carries a row, sheet, user or run id, the caller, step, keep_times or the log", async () => {
  const leaky = {
    ...LIVE_ON_SPEECH,
    caller_user_id: "88888888-8888-4888-8888-888888888888",
    caller_name: "Caller Name Secret",
    run_id: "99999999-9999-4999-8999-999999999999",
    step_seq: 424242,
    keep_times: "keep-times-secret",
    sheet_id: SHEET,
  };
  for (const live of [
    leaky,
    { ...leaky, last_activity_at: "2026-05-31T23:00:00+00:00" }, // abandoned: ended
    { ...leaky, state: "ended", ended_at: "2026-05-31T23:00:00+00:00" }, // idle for good
  ]) {
    for (const kind of ["sheet", "timer"]) {
      const { json } = await body({ live, link: { kind } });
      const text = JSON.stringify(json);
      for (const secret of [...ROW_IDS, SHEET, SHOW_DATE, SHOW, ORG, leaky.caller_user_id, leaky.run_id, "Caller Name Secret", "424242", "keep-times-secret"]) {
        assertEquals(text.includes(secret), false, `${kind} ${live.state} leaks ${secret}`);
      }
      assertEquals(Object.keys(json.snapshot.live).sort(), LIVE_FIELDS);
    }
  }
  const { calls } = setup({ live: leaky, link: { kind: "timer" } });
  assertEquals(tablesRead(calls).has("run_of_show_live_log"), false);
});

Deno.test("a timer link answers 200 with the timer snapshot, ignoring the link's columns", async () => {
  const { res, json } = await body({ live: LIVE_ON_SPEECH, link: { kind: "timer", columns: ["title"] } });
  assertEquals(res.status, 200);
  assertEquals(json, {
    ok: true,
    snapshot: {
      kind: "timer",
      show: { program: "Gala", subProgram: null },
      date: "2026-06-20",
      timeZone: "Europe/Vienna",
      // Time is hidden on the sheet; the timer still gets every set session.
      sessions: [{ number: 1, start: "19:30:00" }],
      plannedMinutes: 135,
      // Opening is left out of timing; sections and notes never go out.
      rows: [{ position: 3, title: "Speech", durationSeconds: 600 }],
      live: {
        state: "live",
        currentPosition: 3,
        currentStartedAt: LIVE_ROW.current_started_at,
        pausedAt: null,
        pausedSeconds: 0,
        showStartedAt: LIVE_ROW.show_started_at,
        plannedStartAt: LIVE_ROW.planned_start_at,
        plannedEndAt: "2026-06-01T13:45:00.000Z",
        endedAt: null,
        serverNow: "2026-06-01T12:00:00.000Z",
      },
      updatedAt: "2026-06-01T10:00:00+00:00",
      orgKind: "staffing",
      allowGerman: false,
      dateFormat: { dateOrder: "dmy", clock: "h23" },
    },
  });
  const other = await body({ live: LIVE_ON_SPEECH, link: { kind: "timer", columns: ["title", "cue", "light"] } });
  assertEquals(other.json, json);
});

Deno.test("a timer link that is revoked, expired, module-off, sharing-off or suspended answers exactly like a sheet link", async () => {
  const cases: Setup[] = [
    { link: { revoked_at: "2026-06-01T11:00:00+00:00" } },
    { link: { expires_at: PAST } },
    { runOfShow: false },
    { shareLinks: { org: false } },
    { org: "suspended" },
  ];
  const etag = await liveEtag({ link: { kind: "timer" } });
  for (const c of cases) {
    const answers = [];
    for (const kind of ["sheet", "timer"]) {
      const { deps, calls } = setup({ ...c, link: { ...(c.link ?? {}), kind } });
      const res = await handle(get(TOKEN, { "If-None-Match": etag }), deps);
      answers.push({
        status: res.status,
        body: await res.json(),
        cache: res.headers.get("Cache-Control"),
        claims: prefixes(calls),
        sheetRead: tablesRead(calls).has("run_of_show_sheets"),
      });
    }
    assertEquals(answers[1], answers[0], JSON.stringify(c));
    assertEquals([404, 410].includes(answers[0].status), true);
  }
});

Deno.test("ETag changes when the live row's updated_at changes", async () => {
  const base = await liveEtag({ live: LIVE_ON_SPEECH });
  assertEquals(await liveEtag({ live: LIVE_ON_SPEECH }), base);
  assertEquals((await liveEtag({ live: { ...LIVE_ON_SPEECH, updated_at: "2026-06-01T11:59:30+00:00" } })) === base, false);
});

Deno.test("ETag and live.state change when only the clock moves a run past 12 hours", async () => {
  // A live run left behind: at 12:00 it is live, 13 hours later it reads as ended.
  const at = (now: string) => body({ live: LIVE_ON_SPEECH, now: new Date(now) });
  const live = await at("2026-06-01T12:00:00Z");
  const abandoned = await at("2026-06-02T01:00:00Z");
  assertEquals(live.json.snapshot.live.state, "live");
  assertEquals(abandoned.json.snapshot.live.state, "ended");
  assertEquals(abandoned.res.headers.get("ETag") === live.res.headers.get("ETag"), false);
  // An explicitly ended run: ended at first, idle once the end is more than 12 hours old.
  const ended = { ...LIVE_ON_SPEECH, state: "ended", current_row_id: null, ended_at: "2026-06-01T11:59:00+00:00" };
  const fresh = await body({ live: ended });
  const old = await body({ live: ended, now: new Date("2026-06-02T00:00:00Z") });
  assertEquals(fresh.json.snapshot.live.state, "ended");
  assertEquals(old.json.snapshot.live.state, "idle");
  assertEquals(old.res.headers.get("ETag") === fresh.res.headers.get("ETag"), false);
  // An old ETag no longer answers 304 after the flip.
  const stale = await body({ live: LIVE_ON_SPEECH, now: new Date("2026-06-02T01:00:00Z") }, {
    "If-None-Match": live.res.headers.get("ETag")!,
  });
  assertEquals(stale.res.status, 200);
});

Deno.test("ETag differs between a sheet and a timer link on the same sheet", async () => {
  assertEquals((await liveEtag({ link: { kind: "timer" } })) === (await liveEtag()), false);
});

Deno.test("ETag is unchanged across two idle polls, even as the clock moves", async () => {
  const a = await body({});
  const b = await body({ now: new Date("2026-06-01T12:00:30Z") });
  assertEquals(a.res.headers.get("ETag"), b.res.headers.get("ETag"));
  const c = await body({ now: new Date("2026-06-01T12:00:30Z") }, { "If-None-Match": a.res.headers.get("ETag")! });
  assertEquals(c.res.status, 304);
});

Deno.test("ETag changes when the date's zone changes", async () => {
  assertEquals((await liveEtag({ zone: "Europe/Lisbon" })) === (await liveEtag()), false);
});

Deno.test("Cache-Control: no-cache while live or paused (200 and 304), max-age=15 while idle or ended", async () => {
  const paused = { ...LIVE_ON_SPEECH, state: "paused", paused_at: "2026-06-01T11:59:30+00:00" };
  const ended = { ...LIVE_ON_SPEECH, state: "ended", current_row_id: null, ended_at: "2026-06-01T11:59:00+00:00" };
  const cases: [Setup, string][] = [
    [{ live: LIVE_ON_SPEECH }, "private, no-cache"],
    [{ live: paused }, "private, no-cache"],
    [{ live: LIVE_ON_SPEECH, link: { kind: "timer" } }, "private, no-cache"],
    [{}, "private, max-age=15"],
    [{ live: { ...LIVE_ROW, state: "idle", current_row_id: null } }, "private, max-age=15"],
    [{ live: ended }, "private, max-age=15"],
    [{ live: { ...LIVE_ON_SPEECH, last_activity_at: "2026-05-31T23:00:00+00:00" } }, "private, max-age=15"],
  ];
  for (const [o, want] of cases) {
    const first = await body(o);
    assertEquals(first.res.status, 200);
    assertEquals(first.res.headers.get("Cache-Control"), want, JSON.stringify(o));
    const again = await body(o, { "If-None-Match": first.res.headers.get("ETag")! });
    assertEquals(again.res.status, 304);
    assertEquals(again.res.headers.get("Cache-Control"), want, `304 ${JSON.stringify(o)}`);
  }
});

Deno.test("a zone lookup error gives 500 and no snapshot", async () => {
  const { deps } = setup({ zone: "error" });
  const res = await handle(get(), deps);
  assertEquals(res.status, 500);
  assertEquals(res.headers.get("Cache-Control"), "no-store");
  assertEquals(await res.json(), { ok: false, reason: "error" });
});
