import type { Database } from "./database.types.ts";
import type { Deps } from "./deps.ts";
import { json } from "./http.ts";
import { retryOnError } from "./retry.ts";
import { isSampleOrg, SAMPLE_READ_ONLY } from "./sample.ts";

/** The org-membership role enum, as generated from the DB schema. */
export type AppRole = Database["public"]["Enums"]["app_role"];

export type AuthOutcome =
  | { ok: true; userId: string | null }
  | { ok: false; response: Response };

/**
 * Constant-time string comparison. Guards against timing side-channels when
 * comparing secrets. We short-circuit on unequal lengths first (length is not
 * secret), then XOR-accumulate every byte so the loop runs for the full length
 * regardless of where (or whether) the bytes differ.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

/** True when the request carries the service-role key as its bearer token. */
export function isServiceRole(deps: Deps, req: Request): boolean {
  const authHeader = req.headers.get("Authorization") ?? "";
  const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  // Constant-time compare so a timing side-channel can't leak the service-role key.
  return serviceKey !== "" && constantTimeEqual(authHeader, `Bearer ${serviceKey}`);
}

/**
 * Validate a user JWT and require one of `roles` in ANY org (coarse gate).
 *
 * org_memberships can hold many rows per user (multi-org), so we cap at one row to
 * avoid PostgREST's "multiple rows returned" error on .maybeSingle().
 */
export async function requireRole(deps: Deps, req: Request, roles: AppRole[]): Promise<AuthOutcome> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: json({ error: "Unauthorized" }, 401) };
  }
  const { data: { user }, error } = await deps.userClient(authHeader).auth.getUser();
  if (error || !user) return { ok: false, response: json({ error: "Unauthorized" }, 401) };

  const { data: roleRow } = await deps.admin
    .from("org_memberships").select("role").eq("user_id", user.id).in("role", roles).limit(1).maybeSingle();
  if (!roleRow) return { ok: false, response: json({ error: "Forbidden" }, 403) };

  return { ok: true, userId: user.id };
}

/**
 * Validate a user JWT and require one of `roles` WITHIN a specific org.
 *
 * Used by org-scoped admin endpoints (e.g. airtable-schema) so an admin of one org
 * cannot act on another. Platform admins (super-admins) bypass the org gate so
 * god-mode works on org-scoped endpoints (mirrors the SQL is_super_admin short-circuit).
 */
export async function requireOrgRole(deps: Deps, req: Request, orgId: string, roles: AppRole[]): Promise<AuthOutcome> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: json({ error: "Unauthorized" }, 401) };
  }
  const { data: { user }, error } = await deps.userClient(authHeader).auth.getUser();
  if (error || !user) return { ok: false, response: json({ error: "Unauthorized" }, 401) };

  // Common path first: an org membership with one of the required roles.
  const { data: roleRow } = await deps.admin
    .from("org_memberships").select("role")
    .eq("user_id", user.id).eq("org_id", orgId).in("role", roles).limit(1).maybeSingle();
  if (roleRow) return refuseSampleOrg(deps, orgId, user.id);

  // Fallback (rare): platform admins pass every org gate (mirrors the SQL is_super_admin short-circuit).
  const { data: superRow } = await deps.admin
    .from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (superRow) return refuseSampleOrg(deps, orgId, user.id);

  return { ok: false, response: json({ error: "Forbidden" }, 403) };
}

/**
 * Org-scoped endpoints act on real data, so a shared sample org (read-only for everyone,
 * even an admin seat) is refused here, AFTER the role check so a non-member still gets the
 * plain 401/403. Fails closed: an org we cannot classify is not served.
 */
async function refuseSampleOrg(deps: Deps, orgId: string, userId: string): Promise<AuthOutcome> {
  try {
    if (await isSampleOrg(deps.admin, orgId)) {
      return { ok: false, response: json({ error: SAMPLE_READ_ONLY }, 403) };
    }
  } catch (e) {
    console.error("requireOrgRole: sample lookup failed", { error: (e as Error).message });
    return { ok: false, response: json({ error: "Sample lookup failed" }, 500) };
  }
  return { ok: true, userId };
}

/**
 * Validate a user JWT and require the caller to be a platform admin (super-admin).
 * Used by /platform edge endpoints (provision-org).
 */
export async function requireSuperAdmin(deps: Deps, req: Request): Promise<AuthOutcome> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: json({ error: "Unauthorized" }, 401) };
  }
  const { data: { user }, error } = await deps.userClient(authHeader).auth.getUser();
  if (error || !user) return { ok: false, response: json({ error: "Unauthorized" }, 401) };

  const { data: row } = await deps.admin
    .from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!row) return { ok: false, response: json({ error: "Forbidden" }, 403) };

  return { ok: true, userId: user.id };
}

/**
 * Require a valid X-Cron-Secret and NOTHING else (cron-only endpoints).
 *
 * Use this for endpoints that must be driven by pg_cron alone — e.g. airtable-poll,
 * which loops EVERY active org and writes cross-org data, so a per-org admin JWT must
 * never be able to trigger it (a role-fallback here would be a cross-tenant hole).
 *
 * The cron secret lives in Supabase Vault (not member-readable app_settings — see
 * migration 20260702120010_cron_secret_to_vault.sql). PostgREST cannot reach the
 * vault/private schemas, so we read it through the service-role-only public RPC
 * `get_cron_secret`. Comparison stays constant-time to avoid a timing oracle.
 * A missing or mismatched header → 401. A lookup that fails even after one retry
 * (a gateway 504, see retry.ts) → 503: that is an outage, not bad credentials, and
 * reporting it as 401 used to send every such blip to the health console as auth.
 */
export async function requireCronSecret(deps: Deps, req: Request): Promise<AuthOutcome> {
  const cronSecret = req.headers.get("X-Cron-Secret");
  if (!cronSecret) return { ok: false, response: json({ error: "Unauthorized" }, 401) };
  const { data: stored, error } = await retryOnError(() => deps.admin.rpc("get_cron_secret"));
  if (error) {
    console.error("requireCronSecret: get_cron_secret lookup failed", { error: error.message });
    return { ok: false, response: json({ error: "Cron secret lookup failed" }, 503) };
  }
  const storedSecret = (stored as string | null) ?? "";
  if (!constantTimeEqual(cronSecret, storedSecret)) {
    return { ok: false, response: json({ error: "Unauthorized" }, 401) };
  }
  return { ok: true, userId: null };
}

/**
 * Accept a valid X-Cron-Secret OR fall back to requireRole.
 *
 * When an X-Cron-Secret header is present it is validated via `requireCronSecret`
 * (constant-time, Vault-backed). Otherwise the caller must satisfy `requireRole`
 * for one of `roles` in ANY org — this coarse role fallback is safe only for
 * endpoints scoped to a single caller/org; cross-org fan-out endpoints must use
 * `requireCronSecret` directly.
 */
export async function requireCronOrRole(deps: Deps, req: Request, roles: AppRole[]): Promise<AuthOutcome> {
  if (req.headers.get("X-Cron-Secret")) {
    return requireCronSecret(deps, req);
  }
  const out = await requireRole(deps, req, roles);
  if (!out.ok || out.userId === null) return out;

  // JWT path: a caller whose only matching seats are in sample orgs (a visitor's admin seat)
  // is refused. Any seat in a real org keeps the coarse gate open, as before.
  const { data: seats } = await deps.admin
    .from("org_memberships").select("org_id").eq("user_id", out.userId).in("role", roles);
  const seatOrgs = (Array.isArray(seats) ? seats : seats ? [seats] : [])
    .map((r) => (r as { org_id?: string }).org_id)
    .filter((id): id is string => typeof id === "string");
  if (seatOrgs.length === 0) return out;
  const { data: sampleRows, error: sampleErr } = await deps.admin
    .from("organizations").select("id").in("id", seatOrgs).not("sample_kind", "is", null);
  if (sampleErr) {
    console.error("requireCronOrRole: sample lookup failed", { error: sampleErr.message });
    return { ok: false, response: json({ error: "Sample lookup failed" }, 500) };
  }
  const sampleIds = new Set((Array.isArray(sampleRows) ? sampleRows : []).map((r) => (r as { id: string }).id));
  if (seatOrgs.every((id) => sampleIds.has(id))) {
    return { ok: false, response: json({ error: SAMPLE_READ_ONLY }, 403) };
  }
  return out;
}
