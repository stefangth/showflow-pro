// run-of-show-view: the public, read-only view of a run of show share link.
//
// `GET run-of-show-view?token=<64 lowercase hex>`. verify_jwt = false: crew open the
// link on a phone with no login. The token is the credential. Like sandbox-view, every
// read is an inline service-role read over an explicit column list, with no
// SECURITY DEFINER RPC for content (so no service-role-grant footgun), and the answer
// is the curated snapshot from snapshot.ts: no artist names, no ids, no token, no
// link name, no hidden column, no column the link did not choose (Title excepted),
// never the Artists column. run_of_show_row_artists, artists, bookings and the live
// log (run_of_show_live_log, actual times) are never read.
//
// A `sheet` link answers the sheet snapshot; a `timer` link (B2 Decision 12) answers
// the timer snapshot: show, date, zone, every session start, the planned length and
// the timed rows, whatever columns the link lists. Both carry the date's zone and the
// public live block (position based, no ids, followState applied; Decisions 2, 3, 11).
//
// Tokens are stored hashed: the link is looked up by `token_hash` = hashShareToken(token)
// (_shared/shareLinks.ts, the twin of SQL run_of_show_share_token_hash), computed once
// after the shape check. No log line carries the token or its hash.
//
// Check order, and why every check precedes the 304 shortcut:
//   1. OPTIONS preflight; anything but GET is 405.
//   2. Throttle bucket `ip` (1,500 per 60 s, throttle.ts) on a keyed HMAC of the IP,
//      before any lookup; the raw IP is never stored or logged. The IP comes from
//      cf-connecting-ip, then x-real-ip, then the leftmost x-forwarded-for entry
//      (client-controlled, last resort only); IPv6 is bucketed by /64. Every bucket
//      fails open on an RPC error: it protects availability and is not an access check.
//   3. Token shape (missing 400, malformed 404 with no table read), then the hash.
//   4. Link by token_hash: unknown 404, a kind other than "sheet" or "timer" 404,
//      revoked 410, expired 410. A timer link refuses exactly like a sheet link.
//   5. run_of_show entitlement (fails closed): off answers exactly like a revoked link.
//      Then the effective run_of_show_share_links setting (org row, else platform
//      default): exactly false answers like a revoked link too. Switching an org's
//      row to false already revokes its links in the database; this also covers a
//      platform default, which revokes nothing. A read error is a 500.
//   6. Org: missing 404, suspended 410.
//      Every refusal in steps 3 to 6 is first charged to bucket `miss` (30 per IP);
//      over it the answer is 429 instead.
//   7. The live row (run_of_show_live by sheet and org; a read error is a 500). The
//      link is charged to `live` (1,200 per link and IP) while the sheet is live or
//      paused after normaliseAbandoned, else to `link` (120 per link and IP), then to
//      `token` (3,000 per link across all IPs). Charging stops at the first refusal.
//   8. Sheet, show date (with duration_minutes), show, org kind, language_packages,
//      all scoped to the link's org; the date's zone (show_date_time_zone, service role).
//   9. ETag over those rows' updated_at, the link's kind and columns, the zone, the
//      followed live state and the live row's updated_at; If-None-Match hit answers 304.
//  10. Rows (capped, with ids to place the current row; ids never leave) and the
//      snapshot, 200.
// A 304 tells a client its cached snapshot is still good, so it may only ever be
// sent for a link that is live right now. A revoked, expired or switched-off link
// must refuse even a client that sends the ETag it got a moment before.
//
// Caching: 200 and 304 carry the ETag. While the sheet is live or paused (after
// followState) they carry `Cache-Control: private, no-cache`, so every 5 s poll
// revalidates and gets a 304 or the new state (B2 Decision 6); otherwise
// `private, max-age=15`. Every refusal is `no-store`; a 429 carries `Retry-After: 60`
// and exposes it to the browser.
import { corsHeaders, preflight } from "../_shared/http.ts";
import { checkFeature } from "../_shared/entitlements.ts";
import { coerceOrgKind } from "../_shared/orgKind.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";
import { resolveOrgSetting } from "../_shared/settings.ts";
import { hashShareToken } from "../_shared/shareLinks.ts";
import { showDateTimeZone } from "../_shared/zones.ts";
import { followState, isRunning } from "../_shared/runOfShow/live.ts";
import {
  buildPublicLive,
  buildPublicSnapshot,
  buildTimerSnapshot,
  clientIp,
  etagFor,
  ifNoneMatchHits,
  linkDurationsShown,
  MAX_PUBLIC_ROWS,
} from "./snapshot.ts";
import { liveStateFromRow, readLiveRow } from "./liveRow.ts";
import { charge, isLiveForThrottle, THROTTLE_WINDOW_SECONDS } from "./throttle.ts";

export { THROTTLE_WINDOW_SECONDS };

const TOKEN = /^[0-9a-f]{64}$/;
const CACHE_IDLE = "private, max-age=15";
/** While live or paused: revalidate every poll (B2 Decision 6). */
const CACHE_LIVE = "private, no-cache";

type Reason = "bad_request" | "not_found" | "revoked" | "expired" | "rate_limited" | "method_not_allowed" | "error";

function refuse(reason: Reason, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ ok: false, reason }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

/** 429: Retry-After is exposed so a polling page can read it and back off (B2 Decision 10). */
function rateLimited(): Response {
  return refuse("rate_limited", 429, {
    "Retry-After": String(THROTTLE_WINDOW_SECONDS),
    "Access-Control-Expose-Headers": "Retry-After",
  });
}

function okHeaders(etag: string, running: boolean): Record<string, string> {
  return {
    ...corsHeaders,
    "Cache-Control": running ? CACHE_LIVE : CACHE_IDLE,
    ETag: etag,
    "Access-Control-Expose-Headers": "ETag",
  };
}

let loggedIpHeaders = false;

/**
 * One-time-per-instance log of which client-IP header NAMES arrive (never values).
 * Follow-up check: the owner confirms on the deployed function that cf-connecting-ip
 * (or x-real-ip) is present, so the throttle is not falling back to the
 * client-controlled x-forwarded-for entry. Remove once confirmed.
 */
function logIpHeaderNames(headers: Headers): void {
  if (loggedIpHeaders) return;
  loggedIpHeaders = true;
  const present = ["cf-connecting-ip", "x-real-ip", "x-forwarded-for"].filter((n) => headers.has(n));
  console.log("run-of-show-view: client ip headers present", { present });
}

interface LinkRow {
  org_id: string; sheet_id: string; expires_at: string; revoked_at: string | null; kind: string; columns: unknown;
}

/**
 * token_hash (A2) is not in the generated types yet, so `.eq("token_hash", …)` does not
 * type-check. Narrow local cast; delete it at the next `supabase gen types` regeneration.
 */
type LinkByHashQuery = {
  eq: (column: "token_hash", value: string) => {
    maybeSingle: () => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
};

/** The link's column keys; anything that is not an array of strings reads as none (Title only). */
const linkColumnKeys = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((k): k is string => typeof k === "string") : [];
interface SheetRow {
  updated_at: string; columns: unknown; builtin_columns: unknown; column_order: unknown; show_date_id: string;
}
interface ShowDateRow {
  date: string; venue: string | null;
  session_1: string | null; session_2: string | null; session_3: string | null;
  duration_minutes: number | null; updated_at: string; show_id: string;
}
interface ShowRow { program: string | null; sub_program: string | null; updated_at: string }
interface PublicRow {
  id: string; position: number; kind: string; title: string; duration_seconds: number | null; timed: boolean; cells: unknown;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "GET") return refuse("method_not_allowed", 405, { Allow: "GET, OPTIONS" });

  logIpHeaderNames(req.headers);
  const ip = clientIp(req.headers);
  if (!(await charge(deps, ["ip"], { ip }))) return rateLimited();
  // Every refusal for a token that does not lead to a live link is charged to the miss
  // bucket first (B2 Decision 9); over its limit the answer is 429, not the refusal.
  const miss = async (reason: Reason, status: number): Promise<Response> =>
    (await charge(deps, ["miss"], { ip })) ? refuse(reason, status) : rateLimited();

  const token = new URL(req.url).searchParams.get("token");
  if (token === null || token === "") return miss("bad_request", 400);
  if (!TOKEN.test(token)) return miss("not_found", 404);

  const admin = deps.admin;
  const readFailed = (what: string, message: string) => {
    console.error(`run-of-show-view: ${what} lookup failed`, { error: message });
    return refuse("error", 500);
  };

  const tokenHash = await hashShareToken(token);
  const { data: linkData, error: linkErr } = await (admin
    .from("run_of_show_share_links")
    .select("org_id, sheet_id, expires_at, revoked_at, kind, columns") as unknown as LinkByHashQuery)
    .eq("token_hash", tokenHash)
    .maybeSingle();
  if (linkErr) return readFailed("link", linkErr.message);
  // `as unknown`: token_hash, kind and columns (A2) are not in the generated types yet.
  const link = linkData as unknown as LinkRow | null;
  if (!link) return miss("not_found", 404);
  if (link.kind !== "sheet" && link.kind !== "timer") return miss("not_found", 404);
  const kind: "sheet" | "timer" = link.kind;
  const linkColumns = linkColumnKeys(link.columns);
  if (link.revoked_at) return miss("revoked", 410);
  if (new Date(link.expires_at).getTime() <= deps.now().getTime()) return miss("expired", 410);

  // checkFeature fails closed for every feature but booking_flow.
  if (!(await checkFeature(admin, link.org_id, "run_of_show"))) return miss("revoked", 410);

  let sharing: unknown;
  try {
    sharing = await resolveOrgSetting<unknown>(admin, link.org_id, "run_of_show_share_links", true);
  } catch (e) {
    const message = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
    return readFailed("share links setting", message);
  }
  if (sharing === false) return miss("revoked", 410);

  const org = link.org_id;
  const { data: orgData, error: orgErr } = await admin
    .from("organizations").select("org_kind, status").eq("id", org).maybeSingle();
  if (orgErr) return readFailed("org", orgErr.message);
  const orgRow = orgData as { org_kind: string; status: string } | null;
  if (!orgRow) return miss("not_found", 404);
  // A suspended org's links stop working like a revoked one (ProtectedRoute does the same for members).
  if (orgRow.status === "suspended") return miss("revoked", 410);

  // The link is valid: charge it per link and IP (the live limit while the sheet is
  // running, else the link limit), then per link across every IP.
  const { row: liveRow, error: liveErr } = await readLiveRow(admin, link.sheet_id, org);
  if (liveErr) return readFailed("live state", liveErr.message);
  const bucket = isLiveForThrottle(liveRow, deps.now().getTime()) ? "live" : "link";
  if (!(await charge(deps, [bucket, "token"], { ip, tokenHash }))) return rateLimited();

  const { data: sheetData, error: sheetErr } = await admin
    .from("run_of_show_sheets")
    .select("updated_at, columns, builtin_columns, column_order, show_date_id")
    .eq("id", link.sheet_id)
    .eq("org_id", org)
    .maybeSingle();
  if (sheetErr) return readFailed("sheet", sheetErr.message);
  // `as unknown`: builtin_columns and column_order (run of show A1) are not in the generated types yet.
  const sheet = sheetData as unknown as SheetRow | null;
  if (!sheet) return refuse("not_found", 404);

  const { data: sdData, error: sdErr } = await admin
    .from("show_dates")
    .select("date, venue, session_1, session_2, session_3, duration_minutes, updated_at, show_id")
    .eq("id", sheet.show_date_id)
    .eq("org_id", org)
    .maybeSingle();
  if (sdErr) return readFailed("show date", sdErr.message);
  const showDate = sdData as ShowDateRow | null;
  if (!showDate) return refuse("not_found", 404);

  const { data: showData, error: showErr } = await admin
    .from("shows")
    .select("program, sub_program, updated_at")
    .eq("id", showDate.show_id)
    .eq("org_id", org)
    .maybeSingle();
  if (showErr) return readFailed("show", showErr.message);
  const show = showData as ShowRow | null;
  if (!show) return refuse("not_found", 404);

  const orgKind = coerceOrgKind(orgRow.org_kind);
  const allowGerman = await checkFeature(admin, org, "language_packages");

  let timeZone: string;
  try {
    timeZone = await showDateTimeZone(admin, sheet.show_date_id);
  } catch (e) {
    return readFailed("time zone", e instanceof Error ? e.message : String(e));
  }

  // The followed state (abandoned reads as ended, ended over 12 h as idle). It is in
  // the ETag, so those flips reach open pages although no row changed (Decision 3).
  const nowMs = deps.now().getTime();
  const followed = followState(liveStateFromRow(liveRow, link.sheet_id), nowMs);
  const running = isRunning(followed);
  // A timer link ignores the link's columns (Decision 12), so they are not in its ETag.
  const etagColumns = kind === "timer" ? [] : linkColumns;

  const etag = await etagFor({
    sheetUpdatedAt: sheet.updated_at,
    showDateUpdatedAt: showDate.updated_at,
    showUpdatedAt: show.updated_at,
    orgKind,
    allowGerman,
    linkColumns: etagColumns,
    kind,
    timeZone,
    liveState: liveRow ? followed.state : "none",
    liveUpdatedAt: liveRow?.updated_at ?? null,
  });
  if (ifNoneMatchHits(req.headers.get("If-None-Match"), etag)) {
    return new Response(null, { status: 304, headers: okHeaders(etag, running) });
  }

  const { data: rowsData, error: rowsErr } = await admin
    .from("run_of_show_rows")
    .select("id, position, kind, title, duration_seconds, timed, cells")
    .eq("sheet_id", link.sheet_id)
    .eq("org_id", org)
    .order("position")
    .limit(MAX_PUBLIC_ROWS);
  if (rowsErr) return readFailed("rows", rowsErr.message);

  // `as unknown`: run_of_show_rows.timed (20261216170000) is not in the generated types yet.
  const rows = (rowsData ?? []) as unknown as PublicRow[];
  const plannedMinutes = typeof showDate.duration_minutes === "number" ? showDate.duration_minutes : null;
  const base = { sheet, showDate, show, rows, orgKind, allowGerman, linkColumns };
  // A timer always carries timing; a sheet link only when it shows Time or Length (Decision 11).
  const durationsShown = kind === "timer" || linkDurationsShown(sheet, linkColumns);
  const live = buildPublicLive({ live: liveRow, rows, plannedMinutes, durationsShown, nowMs });
  const snapshot = kind === "timer"
    ? buildTimerSnapshot({ ...base, plannedMinutes, timeZone, live })
    : buildPublicSnapshot({ ...base, timeZone, live });
  return new Response(JSON.stringify({ ok: true, snapshot }), {
    status: 200,
    headers: { ...okHeaders(etag, running), "Content-Type": "application/json" },
  });
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
