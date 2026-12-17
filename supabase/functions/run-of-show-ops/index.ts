// run-of-show-ops: create, rename or re-column, and revoke read-only share links for a
// run of show sheet.
//
// Actions (POST, user JWT):
//  - `link_create { sheet_id, expires_on?, name?, columns?, kind?, share_files? }` mints a
//    `run_of_show_share_links` row that expires at the end of `expires_on` (in the date's
//    zone: city zone, else workspace zone, else Europe/Berlin;
//    default: the org's run_of_show_defaults.share_expiry option, else the day after the
//    show date, see expiry.ts) and answers
//    `{ ok, link: { id, token, name, columns, kind, expires_at } }`.
//    `kind` is "sheet" (default) or "timer". `columns` omitted: the keys visible on the
//    sheet (visibleLinkKeys), so an older client keeps working. A timer link always
//    stores columns ["title"] and ignores the link column choice, so `kind: "timer"`
//    with a `columns` field is 400 invalid_columns. At most MAX_ACTIVE_LINKS unrevoked, unexpired links per
//    sheet. When the effective run_of_show_share_links setting is false it answers
//    403 share_links_disabled.
//  - `link_update { link_id, name?, columns?, share_files?, kind? }` changes the name,
//    the columns or share_files (at least one) of a live link and answers
//    `{ ok, link: { id, name, columns, kind, expires_at } }`. A revoked or expired link
//    is 409 link_inactive. Expiry never changes here and any kind is 400 invalid_kind.
//    `columns` on a timer link is 400 invalid_columns. Same gate as create.
//  - `link_revoke { link_id }` stamps `revoked_at`. Idempotent: an already revoked
//    link still answers `{ ok: true }`.
//
// Hashing: the table stores only `token_hash` (hashShareToken, the twin of SQL
// run_of_show_share_token_hash). The raw token exists only in the link_create answer:
// this is the one and only time it leaves the server. No log line ever carries a
// token or a hash.
//
// Body checks, before auth and before any table read: 400 bad_request (shape, or
// share_files true until C5), 400 invalid_kind (any kind present that is not in
// ENABLED_LINK_KINDS), 400 invalid_name (over
// LINK_NAME_MAX after trim), 400 invalid_columns (not an array of strings, "artists",
// over LINK_COLUMNS_MAX). Names are trimmed; blank is stored as null. Columns are
// normalized against the sheet (normalizeLinkColumns) once it is read.
//
// Why the service-role client: RLS has no authenticated write policy on
// `run_of_show_share_links` (a token is a credential, so only this function mints
// one), the same reason demo-ops writes `demo_sandbox_links`. Listing links goes
// through the existing RLS select policy from the browser (column grants hide
// token_hash), so there is no list action.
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
// and update) the org's run_of_show_share_links setting. Nothing is written until every
// gate has passed. Revoking stays possible while sharing is off.
import { json, preflight } from "../_shared/http.ts";
import { requireOrgRole } from "../_shared/auth.ts";
import { requireCapability } from "../_shared/capabilities.ts";
import { requireFeature } from "../_shared/entitlements.ts";
import { isSampleRefusal } from "../_shared/sample.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";
import { resolveOrgSetting } from "../_shared/settings.ts";
import type { TablesInsert, TablesUpdate } from "../_shared/database.types.ts";
import {
  ENABLED_LINK_KINDS,
  hashShareToken,
  isLinkColumnsShape,
  LINK_NAME_MAX,
  newShareToken,
  normalizeLinkColumns,
  visibleLinkKeys,
} from "../_shared/shareLinks.ts";
import { defaultExpiryDay, isAllowedExpiryDay, isIsoDay, parseShareExpiryOption } from "./expiry.ts";
import { endOfDayIn } from "../_shared/timeZones.ts";
import { showDateTimeZone } from "../_shared/zones.ts";

/** Most unrevoked, unexpired links one sheet may have at once. */
export const MAX_ACTIVE_LINKS = 10;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Parsed =
  | { action: "link_create"; sheetId: string; expiresOn: string | null; name: string | null; columns: string[] | null; kind: "sheet" | "timer" }
  | { action: "link_update"; linkId: string; name?: string | null; columns?: string[]; shareFiles?: false }
  | { action: "link_revoke"; linkId: string };

type ParseError = "bad_request" | "invalid_kind" | "invalid_name" | "invalid_columns";
type ParseResult = { ok: true; value: Parsed } | { ok: false; error: ParseError };

const fail = (error: ParseError): ParseResult => ({ ok: false, error });

/**
 * The optional link fields shared by create and update. `undefined` means absent.
 * A blank name is null. share_files may only be false until C5.
 */
function parseLinkFields(b: Record<string, unknown>):
  | { ok: true; name?: string | null; columns?: string[]; shareFiles?: false; kind?: "sheet" | "timer" }
  | { ok: false; error: ParseError } {
  if (b.kind !== undefined && !(typeof b.kind === "string" && ENABLED_LINK_KINDS.includes(b.kind))) {
    return { ok: false, error: "invalid_kind" };
  }
  if (b.share_files !== undefined && b.share_files !== false) return { ok: false, error: "bad_request" };
  let name: string | null | undefined;
  if (b.name !== undefined) {
    if (b.name === null) name = null;
    else if (typeof b.name !== "string") return { ok: false, error: "bad_request" };
    else {
      const trimmed = b.name.trim();
      if (trimmed.length > LINK_NAME_MAX) return { ok: false, error: "invalid_name" };
      name = trimmed === "" ? null : trimmed;
    }
  }
  let columns: string[] | undefined;
  if (b.columns !== undefined) {
    if (!isLinkColumnsShape(b.columns)) return { ok: false, error: "invalid_columns" };
    columns = b.columns;
  }
  return {
    ok: true,
    ...(name !== undefined ? { name } : {}),
    ...(columns !== undefined ? { columns } : {}),
    ...(b.share_files === false ? { shareFiles: false as const } : {}),
    ...(b.kind !== undefined ? { kind: b.kind as "sheet" | "timer" } : {}),
  };
}

function parseBody(body: unknown): ParseResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("bad_request");
  const b = body as Record<string, unknown>;
  if (b.action === "link_create") {
    if (!isUuid(b.sheet_id)) return fail("bad_request");
    let expiresOn: string | null = null;
    if (b.expires_on !== undefined && b.expires_on !== null) {
      if (typeof b.expires_on !== "string" || !isIsoDay(b.expires_on)) return fail("bad_request");
      expiresOn = b.expires_on;
    }
    const fields = parseLinkFields(b);
    if (!fields.ok) return fields;
    // A timer link ignores the column choice: refuse one rather than ignore it.
    if (fields.kind === "timer" && fields.columns !== undefined) return fail("invalid_columns");
    return {
      ok: true,
      value: {
        action: "link_create",
        kind: fields.kind ?? "sheet",
        sheetId: b.sheet_id,
        expiresOn,
        name: fields.name ?? null,
        columns: fields.columns ?? null,
      },
    };
  }
  if (b.action === "link_update") {
    if (!isUuid(b.link_id)) return fail("bad_request");
    // A link's kind is fixed at creation: refuse it here rather than ignore it.
    if (b.kind !== undefined) return fail("invalid_kind");
    const fields = parseLinkFields(b);
    if (!fields.ok) return fields;
    if (fields.name === undefined && fields.columns === undefined && fields.shareFiles === undefined) {
      return fail("bad_request");
    }
    const { ok: _ok, kind: _kind, ...rest } = fields;
    return { ok: true, value: { action: "link_update", linkId: b.link_id, ...rest } };
  }
  if (b.action === "link_revoke") {
    if (!isUuid(b.link_id)) return fail("bad_request");
    return { ok: true, value: { action: "link_revoke", linkId: b.link_id } };
  }
  return fail("bad_request");
}

/**
 * Link row columns added by 20261216* (name, columns, kind, share_files, token_hash)
 * are not in the generated types yet: these local shapes are cast once at each
 * boundary. Delete the casts at the next `supabase gen types` regeneration.
 */
interface LinkInsert {
  sheet_id: string;
  expires_at: string;
  created_by: string | null;
  token_hash: string;
  name: string | null;
  columns: string[];
  kind: "sheet" | "timer";
}
interface LinkUpdate { name?: string | null; columns?: string[]; share_files?: false }
interface LinkAnswerRow { id: string; name: string | null; columns: string[]; kind: string; expires_at: string }
const LINK_ANSWER_COLUMNS = "id, name, columns, kind, expires_at";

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
const errorMessage = (e: unknown) =>
  e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);

/** The effective run_of_show_share_links setting; only exactly false switches sharing off. */
async function sharingOff(deps: Deps, orgId: string): Promise<boolean> {
  const value = await resolveOrgSetting<unknown>(deps.admin, orgId, "run_of_show_share_links", true);
  return value === false;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const result = parseBody(raw);
  if (!result.ok) return json({ error: result.error }, 400);
  const parsed = result.value;

  // Authenticate before any row lookup, so an anonymous caller cannot probe which
  // sheet or link ids exist. The org-scoped role check follows once the org is known.
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
  const { data: { user }, error: userErr } = await deps.userClient(authHeader).auth.getUser();
  if (userErr || !user) return json({ error: "Unauthorized" }, 401);

  const admin = deps.admin;

  if (parsed.action === "link_create") {
    const { data: sheetData, error: sheetErr } = await admin
      .from("run_of_show_sheets").select("org_id, show_date_id, columns, builtin_columns").eq("id", parsed.sheetId).maybeSingle();
    if (sheetErr) {
      console.error("run-of-show-ops: sheet lookup failed", { error: sheetErr.message });
      return json({ error: "lookup_failed" }, 500);
    }
    // `as unknown`: builtin_columns (run of show A1) is not in the generated types yet.
    const sheet = sheetData as unknown as
      | { org_id: string; show_date_id: string; columns: unknown; builtin_columns: unknown }
      | null;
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
      console.error("run-of-show-ops: settings lookup failed", { error: errorMessage(e) });
      return json({ error: "lookup_failed" }, 500);
    }
    if (sharingSetting === false) return json({ error: "share_links_disabled" }, 403);

    const now = deps.now();
    // The link's day is a venue day: today and 24:00 are in the date's zone.
    let zone: string;
    try {
      zone = await showDateTimeZone(admin, sheet.show_date_id);
    } catch (e) {
      console.error("run-of-show-ops: zone lookup failed", { error: errorMessage(e) });
      return json({ error: "lookup_failed" }, 500);
    }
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
      day = defaultExpiryDay(showDate.date, now, parseShareExpiryOption(defaultsSetting), zone);
    }
    if (!isAllowedExpiryDay(day, now, zone)) return json({ error: "invalid_expiry" }, 400);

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

    // Columns: the caller's choice normalized against the sheet, else every key
    // visible on the sheet. null only when adding "title" overflows LINK_COLUMNS_MAX.
    const columns = parsed.kind === "timer"
      ? ["title"]
      : parsed.columns === null
      ? visibleLinkKeys(sheet.columns, sheet.builtin_columns)
      : normalizeLinkColumns(parsed.columns, sheet.columns);
    if (columns === null) return json({ error: "invalid_columns" }, 400);

    // The raw token is never stored and never logged: only its hash is written.
    const token = newShareToken();
    // org_id omitted: trg_derive_org_id derives it from sheet_id. share_files is left
    // at its default (false) until C5.
    const payload: LinkInsert = {
      sheet_id: parsed.sheetId,
      expires_at: endOfDayIn(zone, day).toISOString(),
      created_by: auth.userId,
      token_hash: await hashShareToken(token),
      name: parsed.name,
      columns,
      kind: parsed.kind,
    };
    const { data: inserted, error: insErr } = await admin
      .from("run_of_show_share_links")
      .insert(payload as unknown as TablesInsert<"run_of_show_share_links">)
      .select(LINK_ANSWER_COLUMNS)
      .single();
    if (insErr || !inserted) {
      console.error("run-of-show-ops: link insert failed", { code: (insErr as { code?: string } | null)?.code ?? null });
      return writeFailed();
    }
    const link = inserted as unknown as LinkAnswerRow;
    return json({
      ok: true,
      link: { id: link.id, token, name: link.name, columns: link.columns, kind: link.kind, expires_at: link.expires_at },
    });
  }

  if (parsed.action === "link_update") {
    const { data: rowData, error: rowErr } = await admin
      .from("run_of_show_share_links")
      .select("org_id, sheet_id, revoked_at, expires_at, kind")
      .eq("id", parsed.linkId)
      .maybeSingle();
    if (rowErr) {
      console.error("run-of-show-ops: link lookup failed", { error: rowErr.message });
      return json({ error: "lookup_failed" }, 500);
    }
    const row = rowData as { org_id: string; sheet_id: string; revoked_at: string | null; expires_at: string; kind: string } | null;
    if (!row) return json({ error: "not_found" }, 404);

    const auth = await gate(deps, req, row.org_id);
    if (!auth.ok) return auth.response;
    const denied = await requireFeature(deps, row.org_id, "run_of_show");
    if (denied) return denied;
    try {
      if (await sharingOff(deps, row.org_id)) return json({ error: "share_links_disabled" }, 403);
    } catch (e) {
      console.error("run-of-show-ops: settings lookup failed", { error: errorMessage(e) });
      return json({ error: "lookup_failed" }, 500);
    }

    const now = deps.now();
    if (row.revoked_at !== null || new Date(row.expires_at).getTime() <= now.getTime()) {
      return json({ error: "link_inactive" }, 409);
    }

    // A timer link's columns are fixed at ["title"].
    if (parsed.columns !== undefined && row.kind === "timer") return json({ error: "invalid_columns" }, 400);

    const patch: LinkUpdate = {};
    if (parsed.name !== undefined) patch.name = parsed.name;
    if (parsed.columns !== undefined) {
      const { data: sheetData, error: sheetErr } = await admin
        .from("run_of_show_sheets").select("columns").eq("id", row.sheet_id).eq("org_id", row.org_id).maybeSingle();
      if (sheetErr) {
        console.error("run-of-show-ops: sheet lookup failed", { error: sheetErr.message });
        return json({ error: "lookup_failed" }, 500);
      }
      const sheet = sheetData as { columns: unknown } | null;
      if (!sheet) return json({ error: "not_found" }, 404);
      const columns = normalizeLinkColumns(parsed.columns, sheet.columns);
      if (columns === null) return json({ error: "invalid_columns" }, 400);
      patch.columns = columns;
    }
    if (parsed.shareFiles === false) patch.share_files = false;

    // Scoped to the row's org and to a still-live link, so a revoke or expiry racing
    // this update wins: no row matches and the answer is 409.
    const { data: updated, error: updErr } = await admin
      .from("run_of_show_share_links")
      .update(patch as unknown as TablesUpdate<"run_of_show_share_links">)
      .eq("id", parsed.linkId)
      .eq("org_id", row.org_id)
      .is("revoked_at", null)
      .gt("expires_at", now.toISOString())
      .select(LINK_ANSWER_COLUMNS)
      .maybeSingle();
    if (updErr) {
      console.error("run-of-show-ops: link update failed", { code: (updErr as { code?: string }).code ?? null });
      return writeFailed();
    }
    if (!updated) return json({ error: "link_inactive" }, 409);
    const link = updated as unknown as LinkAnswerRow;
    return json({
      ok: true,
      link: { id: link.id, name: link.name, columns: link.columns, kind: link.kind, expires_at: link.expires_at },
    });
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
