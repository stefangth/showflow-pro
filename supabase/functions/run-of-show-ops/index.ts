// run-of-show-ops: create and revoke read-only share links for a run of show sheet.
//
// Actions (POST, user JWT):
//  - `link_create { sheet_id, expires_on? }` mints a `run_of_show_share_links` row
//    that expires at the end of `expires_on` (Europe/Berlin; default: the org's
//    run_of_show_defaults.share_expiry option, else the day after the show date, see
//    expiry.ts) and answers `{ ok, link: { id, token, expires_at } }`.
//    At most MAX_ACTIVE_LINKS unrevoked, unexpired links per sheet. When the effective
//    run_of_show_share_links setting is false it answers 403 share_links_disabled.
//  - `link_revoke { link_id }` stamps `revoked_at`. Idempotent: an already revoked
//    link still answers `{ ok: true }`.
//
// Why the service-role client: RLS has no authenticated write policy on
// `run_of_show_share_links` (a token is a credential, so only this function mints
// one), the same reason demo-ops writes `demo_sandbox_links`. Listing links goes
// through the existing RLS select policy from the browser, so there is no list action.
//
// Why the org comes from the row: the org of a sheet or a link is read server-side
// (`run_of_show_sheets.org_id`, `run_of_show_share_links.org_id`). A body `org_id`
// is never read, so a caller cannot point the gate at an org they belong to while
// writing a row of another. `org_id` is never sent on insert either: the
// trg_derive_org_id trigger derives it from `sheet_id`.
//
// Gate order (the close-offer-tier pattern): validate the body, require a valid
// JWT (401) before any row lookup, resolve the org (404), then
// requireOrgRole(admin); if that is the sample read-only refusal return it as is;
// else requireOrgRole(producer) plus the producer_can_edit_run_of_show capability.
// Super-admins pass the admin branch. Then the run_of_show entitlement, then (create
// only) the org's run_of_show_share_links setting. Nothing is written until every gate
// has passed. Revoking stays possible while sharing is off.
import { json, preflight } from "../_shared/http.ts";
import { requireOrgRole } from "../_shared/auth.ts";
import { requireCapability } from "../_shared/capabilities.ts";
import { requireFeature } from "../_shared/entitlements.ts";
import { isSampleRefusal } from "../_shared/sample.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";
import { resolveOrgSetting } from "../_shared/settings.ts";
import type { TablesInsert } from "../_shared/database.types.ts";
import { berlinEndOfDay, defaultExpiryDay, isAllowedExpiryDay, isIsoDay, parseShareExpiryOption } from "./expiry.ts";

/** Most unrevoked, unexpired links one sheet may have at once. */
export const MAX_ACTIVE_LINKS = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Parsed =
  | { action: "link_create"; sheetId: string; expiresOn: string | null }
  | { action: "link_revoke"; linkId: string };

function parseBody(body: unknown): Parsed | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.action === "link_create") {
    if (!isUuid(b.sheet_id)) return null;
    if (b.expires_on !== undefined && b.expires_on !== null) {
      if (typeof b.expires_on !== "string" || !isIsoDay(b.expires_on)) return null;
      return { action: "link_create", sheetId: b.sheet_id, expiresOn: b.expires_on };
    }
    return { action: "link_create", sheetId: b.sheet_id, expiresOn: null };
  }
  if (b.action === "link_revoke") {
    if (!isUuid(b.link_id)) return null;
    return { action: "link_revoke", linkId: b.link_id };
  }
  return null;
}

/** Admin, or producer with the edit capability, of `orgId`. */
async function gate(deps: Deps, req: Request, orgId: string): Promise<{ ok: true; userId: string | null } | { ok: false; response: Response }> {
  const adminAuth = await requireOrgRole(deps, req, orgId, ["admin"]);
  if (!adminAuth.ok) {
    if (await isSampleRefusal(adminAuth.response)) return adminAuth;
    const producerAuth = await requireOrgRole(deps, req, orgId, ["producer"]);
    if (!producerAuth.ok) return producerAuth;
    const capGate = await requireCapability(deps, orgId, "producer_can_edit_run_of_show");
    if (capGate) return { ok: false, response: capGate };
    return producerAuth;
  }
  return adminAuth;
}

const writeFailed = () => json({ error: "write_failed" }, 500);

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const parsed = parseBody(raw);
  if (!parsed) return json({ error: "bad_request" }, 400);

  // Authenticate before any row lookup, so an anonymous caller cannot probe which
  // sheet or link ids exist. The org-scoped role check follows once the org is known.
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const { data: { user }, error: userErr } = await deps.userClient(authHeader).auth.getUser();
  if (userErr || !user) return json({ error: "Unauthorized" }, 401);

  const admin = deps.admin;

  if (parsed.action === "link_create") {
    const { data: sheetData, error: sheetErr } = await admin
      .from("run_of_show_sheets").select("org_id, show_date_id").eq("id", parsed.sheetId).maybeSingle();
    if (sheetErr) {
      console.error("run-of-show-ops: sheet lookup failed", { error: sheetErr.message });
      return json({ error: "lookup_failed" }, 500);
    }
    const sheet = sheetData as { org_id: string; show_date_id: string } | null;
    if (!sheet) return json({ error: "not_found" }, 404);

    const auth = await gate(deps, req, sheet.org_id);
    if (!auth.ok) return auth.response;
    const denied = await requireFeature(deps, sheet.org_id, "run_of_show");
    if (denied) return denied;

    // Org settings (org row, else platform default). Only exactly false switches
    // sharing off, the same rule as run_of_show_share_links_allowed in SQL.
    let sharingSetting: unknown;
    let defaultsSetting: unknown = null;
    try {
      sharingSetting = await resolveOrgSetting<unknown>(admin, sheet.org_id, "run_of_show_share_links", true);
      if (sharingSetting !== false && parsed.expiresOn === null) {
        defaultsSetting = await resolveOrgSetting<unknown>(admin, sheet.org_id, "run_of_show_defaults", null);
      }
    } catch (e) {
      const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
      console.error("run-of-show-ops: settings lookup failed", { error: message });
      return json({ error: "lookup_failed" }, 500);
    }
    if (sharingSetting === false) return json({ error: "share_links_disabled" }, 403);

    const now = deps.now();
    let day = parsed.expiresOn;
    if (day === null) {
      const { data: sdData, error: sdErr } = await admin
        .from("show_dates").select("date").eq("id", sheet.show_date_id).maybeSingle();
      if (sdErr) {
        console.error("run-of-show-ops: show date lookup failed", { error: sdErr.message });
        return json({ error: "lookup_failed" }, 500);
      }
      const showDate = sdData as { date: string } | null;
      if (!showDate) return json({ error: "not_found" }, 404);
      day = defaultExpiryDay(showDate.date, now, parseShareExpiryOption(defaultsSetting));
    }
    if (!isAllowedExpiryDay(day, now)) return json({ error: "invalid_expiry" }, 400);

    const { data: activeData, error: countErr } = await admin
      .from("run_of_show_share_links").select("id")
      .eq("sheet_id", parsed.sheetId)
      .is("revoked_at", null)
      .gt("expires_at", now.toISOString())
      .limit(MAX_ACTIVE_LINKS);
    if (countErr) {
      console.error("run-of-show-ops: active link count failed", { error: countErr.message });
      return json({ error: "lookup_failed" }, 500);
    }
    if (((activeData as unknown[] | null)?.length ?? 0) >= MAX_ACTIVE_LINKS) {
      return json({ error: "too_many_links" }, 409);
    }

    // org_id omitted: trg_derive_org_id derives it from sheet_id. The generated
    // Insert type cannot know that, hence the Omit and the single cast below.
    const payload: Omit<TablesInsert<"run_of_show_share_links">, "org_id"> = {
      sheet_id: parsed.sheetId,
      expires_at: berlinEndOfDay(day).toISOString(),
      created_by: auth.userId,
    };
    const { data: inserted, error: insErr } = await admin
      .from("run_of_show_share_links")
      .insert(payload as TablesInsert<"run_of_show_share_links">)
      .select("id, token, expires_at")
      .single();
    if (insErr || !inserted) {
      console.error("run-of-show-ops: link insert failed", { error: insErr?.message });
      return writeFailed();
    }
    const link = inserted as { id: string; token: string; expires_at: string };
    return json({ ok: true, link: { id: link.id, token: link.token, expires_at: link.expires_at } });
  }

  // link_revoke
  const { data: linkData, error: linkErr } = await admin
    .from("run_of_show_share_links").select("org_id").eq("id", parsed.linkId).maybeSingle();
  if (linkErr) {
    console.error("run-of-show-ops: link lookup failed", { error: linkErr.message });
    return json({ error: "lookup_failed" }, 500);
  }
  const link = linkData as { org_id: string } | null;
  if (!link) return json({ error: "not_found" }, 404);

  const auth = await gate(deps, req, link.org_id);
  if (!auth.ok) return auth.response;
  const denied = await requireFeature(deps, link.org_id, "run_of_show");
  if (denied) return denied;

  // Scoped to the row's org and to a still-live link: an already revoked link
  // matches nothing and keeps its first revoked_at (idempotent 200).
  const { error: updErr } = await admin
    .from("run_of_show_share_links")
    .update({ revoked_at: deps.now().toISOString() })
    .eq("id", parsed.linkId)
    .eq("org_id", link.org_id)
    .is("revoked_at", null);
  if (updErr) {
    console.error("run-of-show-ops: link revoke failed", { error: updErr.message });
    return writeFailed();
  }
  return json({ ok: true });
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
