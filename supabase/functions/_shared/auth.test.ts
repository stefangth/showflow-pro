import { assertEquals } from "./test-asserts.ts";
import { failRpcOnce, makeFakeDeps, makeRequest } from "./testing.ts";
import { requireRole, requireOrgRole, requireCronOrRole, requireCronSecret, isServiceRole, constantTimeEqual } from "./auth.ts";

Deno.test("requireRole rejects a request with no Bearer token (401)", async () => {
  const { deps } = makeFakeDeps();
  const out = await requireRole(deps, makeRequest({ headers: {} }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireRole rejects a valid user lacking the role (403)", async () => {
  const { deps } = makeFakeDeps({ authUser: { id: "u1" }, tables: { org_memberships: { data: null, error: null } } });
  const out = await requireRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 403);
});

Deno.test("requireRole accepts a user whose role is in org_memberships and returns userId", async () => {
  const { deps } = makeFakeDeps({ authUser: { id: "u1" }, tables: { org_memberships: { data: { role: "admin" }, error: null } } });
  const out = await requireRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), ["admin", "producer"]);
  assertEquals(out.ok, true);
  if (out.ok) assertEquals(out.userId, "u1");
});

Deno.test("requireOrgRole rejects a request with no Bearer token (401)", async () => {
  const { deps } = makeFakeDeps();
  const out = await requireOrgRole(deps, makeRequest({ headers: {} }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireOrgRole rejects a user with no membership row in the org (403)", async () => {
  const { deps } = makeFakeDeps({ authUser: { id: "u1" }, tables: { org_memberships: { data: null, error: null } } });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 403);
});

Deno.test("requireOrgRole accepts an org member holding the role and returns userId", async () => {
  const { deps } = makeFakeDeps({ authUser: { id: "u1" }, tables: { org_memberships: { data: { role: "admin" }, error: null } } });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin", "producer"]);
  assertEquals(out.ok, true);
  if (out.ok) assertEquals(out.userId, "u1");
});

Deno.test("requireCronOrRole accepts a matching cron secret without a JWT (secret from the Vault-backed RPC)", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { "X-Cron-Secret": "secret123" } }), ["admin"]);
  assertEquals(out.ok, true);
  if (out.ok) assertEquals(out.userId, null);
});

Deno.test("requireCronOrRole rejects a wrong cron secret (401)", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { "X-Cron-Secret": "nope" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireCronOrRole rejects a wrong secret of the SAME length (401)", async () => {
  // "secret123" and "secret124" are both 9 chars — exercises the constant-time
  // compare's equal-length branch (must run and return false).
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { "X-Cron-Secret": "secret124" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireCronOrRole treats a null RPC secret as empty — any non-empty header is rejected (401)", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: null, error: null } } });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { "X-Cron-Secret": "anything" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireCronSecret accepts a matching cron secret and returns a null userId", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronSecret(deps, makeRequest({ headers: { "X-Cron-Secret": "secret123" } }));
  assertEquals(out.ok, true);
  if (out.ok) assertEquals(out.userId, null);
});

Deno.test("requireCronSecret rejects a missing header (401) — no role fallback", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: { org_memberships: { data: { role: "admin" }, error: null } },
    rpcs: { get_cron_secret: { data: "secret123", error: null } },
  });
  // Even a valid admin JWT is rejected: requireCronSecret never falls back to requireRole.
  const out = await requireCronSecret(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }));
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireCronSecret rejects a wrong cron secret (401)", async () => {
  const { deps } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronSecret(deps, makeRequest({ headers: { "X-Cron-Secret": "nope" } }));
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireCronSecret rejects a missing header (401) without looking the secret up", async () => {
  const { deps, calls } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  const out = await requireCronSecret(deps, makeRequest());
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
  assertEquals(calls.some((c) => c.table === "rpc:get_cron_secret"), false);
});

Deno.test("requireCronSecret retries a transient secret-lookup error once and then accepts", async () => {
  const { deps, calls, client } = makeFakeDeps({ rpcs: { get_cron_secret: { data: "secret123", error: null } } });
  failRpcOnce(client, "get_cron_secret");
  const out = await requireCronSecret(deps, makeRequest({ headers: { "X-Cron-Secret": "secret123" } }));
  assertEquals(out.ok, true);
  assertEquals(calls.filter((c) => c.table === "rpc:get_cron_secret").length, 2);
});

Deno.test("requireCronSecret reports a failed secret lookup as 503, not a false 401", async () => {
  // A gateway 504 on get_cron_secret used to leave the stored secret empty, so a
  // correct header was reported as "Unauthorized". It is an outage, not bad auth.
  const { deps, calls } = makeFakeDeps({
    rpcs: { get_cron_secret: { data: null, error: { message: "Gateway Timeout" } } },
  });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { "X-Cron-Secret": "secret123" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) {
    assertEquals(out.response.status, 503);
    assertEquals(await out.response.json(), { error: "Cron secret lookup failed" });
  }
  assertEquals(calls.filter((c) => c.table === "rpc:get_cron_secret").length, 2);
});

Deno.test("constantTimeEqual: equal strings → true, unequal (same/diff length) → false", () => {
  assertEquals(constantTimeEqual("abc", "abc"), true);
  assertEquals(constantTimeEqual("abc", "abd"), false); // same length, differs
  assertEquals(constantTimeEqual("abc", "abcd"), false); // different length
  assertEquals(constantTimeEqual("", ""), true);
});

Deno.test("isServiceRole detects the service-role bearer token (constant-time compare)", () => {
  const { deps } = makeFakeDeps({ envVars: { SUPABASE_SERVICE_ROLE_KEY: "svc" } });
  assertEquals(isServiceRole(deps, makeRequest({ headers: { Authorization: "Bearer svc" } })), true);
  assertEquals(isServiceRole(deps, makeRequest({ headers: { Authorization: "Bearer other" } })), false);
  // Same-length wrong token → exercises the constant-time compare's equal-length branch.
  assertEquals(isServiceRole(deps, makeRequest({ headers: { Authorization: "Bearer sv1" } })), false);
});

Deno.test("isServiceRole returns false when the service key env var is unset", () => {
  const { deps } = makeFakeDeps({ envVars: {} });
  assertEquals(isServiceRole(deps, makeRequest({ headers: { Authorization: "Bearer " } })), false);
});

// ── Sample orgs: edge refusal ──────────────────────────────────────────────
Deno.test("requireOrgRole refuses an admin of a sample org with 403 sample_read_only", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      organizations: { data: { sample_kind: "production" }, error: null },
    },
  });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) {
    assertEquals(out.response.status, 403);
    assertEquals(await out.response.json(), { error: "sample_read_only" });
  }
});

Deno.test("requireOrgRole on a sample org still gives a non-member the plain 403 Forbidden", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: null, error: null },
      organizations: { data: { sample_kind: "production" }, error: null },
    },
  });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(await out.response.json(), { error: "Forbidden" });
});

Deno.test("requireOrgRole on a sample org keeps the 401 for a missing token", async () => {
  const { deps } = makeFakeDeps({ tables: { organizations: { data: { sample_kind: "production" }, error: null } } });
  const out = await requireOrgRole(deps, makeRequest({ headers: {} }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 401);
});

Deno.test("requireOrgRole accepts an admin of a real org (sample_kind null)", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      organizations: { data: { sample_kind: null }, error: null },
    },
  });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin"]);
  assertEquals(out.ok, true);
});

Deno.test("requireOrgRole fails closed (500) when the sample lookup errors", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: { role: "admin" }, error: null },
      organizations: { data: null, error: { message: "boom" } },
    },
  });
  const out = await requireOrgRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), "org-1", ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) assertEquals(out.response.status, 500);
});

Deno.test("requireCronOrRole JWT path refuses a caller whose only matching seats are in sample orgs", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: [{ role: "admin", org_id: "s1" }], error: null },
      organizations: { data: [{ id: "s1" }], error: null },
    },
  });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), ["admin"]);
  assertEquals(out.ok, false);
  if (!out.ok) {
    assertEquals(out.response.status, 403);
    assertEquals(await out.response.json(), { error: "sample_read_only" });
  }
});

Deno.test("requireCronOrRole JWT path accepts a caller with a seat in a real org", async () => {
  const { deps } = makeFakeDeps({
    authUser: { id: "u1" },
    tables: {
      org_memberships: { data: [{ role: "admin", org_id: "real" }], error: null },
      organizations: { data: [], error: null },
    },
  });
  const out = await requireCronOrRole(deps, makeRequest({ headers: { Authorization: "Bearer jwt" } }), ["admin"]);
  assertEquals(out.ok, true);
});
