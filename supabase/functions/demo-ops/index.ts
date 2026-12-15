// Demo-ops: the callable surface for demo-org operations.
//
// Consumes the `wipe_demo_org` / `seed_demo_org` / `run_demo_cue` RPCs. Four actions:
//  - `flag_and_seed` (super-admin only): marks an already-provisioned org
//    `is_demo = true`, upserts the `hire_orders` and `run_of_show` entitlements on, and seeds it.
//    The frontend calls `provision-org` FIRST (org + first-admin + invite),
//    then this — `demo-ops` cannot re-invoke `provision-org` itself (its
//    `requireSuperAdmin` gate rejects a service-role fn-to-fn call), and
//    re-implementing account/membership/email would duplicate that code.
//  - `reset` / `wipe` / `cue` / `link_create` / `link_revoke` (org-admin;
//    super-admins pass too via the requireOrgRole fallback): re-asserts `is_demo`
//    at the edge (defense in depth on top of each RPC's own guard), then dispatches.
//    `reset` = wipe then seed; `wipe` = wipe only. There is deliberately NO bare
//    seed-only action: `seed_demo_org` inserts fixed rows (e.g. order_no
//    HO-DEMO-0001..0003) and is NOT idempotent, so it only runs on a fresh org
//    (flag_and_seed) or right after a wipe (reset). `cue` drives the guided demo
//    tour: DB-mutation cue ids go to
//    `run_demo_cue`; `cue_id: "issue_hire_order"` goes to `generate-hire-orders`.
//    `link_create` mints a `demo_sandbox_links` row (returns its token +
//    expires_at) for the read-only sandbox link (Phase 3); `link_revoke`
//    stamps `revoked_at` scoped to org+token, idempotently. Both write via
//    the service-role client because RLS has no authenticated write policy
//    on `demo_sandbox_links` — that is exactly why they run inside demo-ops.
import { preflight, json } from "../_shared/http.ts";
import { requireOrgRole, requireSuperAdmin } from "../_shared/auth.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";
import type { RunDemoCueArgs, RunDemoCueResult, SeedDemoOrgArgs } from "../_shared/rows.ts";

type Action = "reset" | "wipe" | "flag_and_seed" | "cue" | "link_create" | "link_revoke";

type Body = {
  action: Action;
  org_id?: string;
  volume?: "small" | "full";
  cue_id?: string;
  /** cue, reset, flag_and_seed: language of the sentences the RPC writes. Default "en". */
  lang?: string;
  token?: string;
  /** reset only: also clear scene position / sim clock / prospect label (new-prospect restart). */
  reset_state?: boolean;
};

const VALID_ACTIONS: Action[] = ["reset", "wipe", "flag_and_seed", "cue", "link_create", "link_revoke"];

// DB-mutation cues dispatched to the run_demo_cue RPC (Task 2). `issue_hire_order`
// is handled separately below via generate-hire-orders.
const DB_CUES = ["artist_accepts_offer", "run_clock_to_1700", "drop_notifications", "fill_date"];

async function assertDemoOrg(deps: Deps, orgId: string): Promise<boolean> {
  const { data } = await deps.admin.from("organizations").select("is_demo").eq("id", orgId).maybeSingle();
  return (data as { is_demo?: boolean } | null)?.is_demo === true;
}

const STORAGE_PAGE = 1000;

// List one storage prefix and remove the objects `shouldRemove` selects. Best-effort:
// storage cleanup is demo hygiene, not correctness, so failures are logged (not thrown)
// and a full page is logged as "may be incomplete" rather than silently truncated.
async function removeStorageObjects(
  deps: Deps,
  prefix: string,
  shouldRemove: (name: string) => boolean,
): Promise<void> {
  try {
    const { data, error } = await deps.admin.storage.from("hire-orders").list(prefix, { limit: STORAGE_PAGE });
    if (error) {
      console.warn("demo cleanup: storage list failed", { prefix, error: error.message });
      return;
    }
    const names = (data as Array<{ name: string }> | null) ?? [];
    if (names.length === STORAGE_PAGE) {
      console.warn("demo cleanup: storage list hit the page limit, some objects may remain", { prefix });
    }
    const paths = names.filter((o) => shouldRemove(o.name)).map((o) => `${prefix}/${o.name}`);
    if (paths.length === 0) return;
    const { error: rmErr } = await deps.admin.storage.from("hire-orders").remove(paths);
    if (rmErr) console.warn("demo cleanup: storage remove failed", { prefix, error: rmErr.message });
  } catch (e) {
    console.warn("demo cleanup: storage cleanup threw", { prefix, error: (e as Error).message });
  }
}

// Hire-order artifacts live under `<orgId>/` in the `hire-orders` bucket: order PDFs
// (`<order_no>.pdf` / `<order_no>-signed.pdf`) at the top level, and per-order drawn
// signatures at `<orgId>/signatures/<order_no>.png`. wipe_demo_org cannot delete
// storage.objects (a protect_delete trigger forbids direct SQL deletes), so a
// wipe/reset removes them via the Storage API here.
async function removeOrgHireOrderPdfs(deps: Deps, orgId: string): Promise<void> {
  // Top level: only order PDFs. The letterhead agent signature (`agent-signature.png`,
  // top level) lives in preserved app_settings and must survive a wipe -- deleting it
  // would blank the signature line on future issued PDFs, so keep every non-PDF here.
  await removeStorageObjects(deps, orgId, (name) => name.endsWith(".pdf"));
  // Nested: every per-order drawn signature (all orphaned once hire_orders are wiped).
  await removeStorageObjects(deps, `${orgId}/signatures`, () => true);
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();

  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.action || !body?.org_id) return json({ error: "bad_request" }, 400);
  if (!VALID_ACTIONS.includes(body.action)) return json({ error: "bad_request" }, 400);
  const orgId = body.org_id;
  const volume = body.volume ?? "full";
  const lang = body.lang ?? "en";
  if (lang !== "en" && lang !== "de") return json({ error: "bad_request" }, 400);
  // seed_demo_org's generated args predate p_lang: declared in rows.ts, cast at the call.
  const seedDemoOrg = (args: SeedDemoOrgArgs) =>
    (deps.admin.rpc as unknown as (
      fn: string,
      a: SeedDemoOrgArgs,
    ) => Promise<{ error: { message: string } | null }>).call(deps.admin, "seed_demo_org", args);

  // flag_and_seed is platform-only: the org already exists (provision-org created it +
  // its admin + invite); here we only stamp is_demo, enable hire_orders and run_of_show, and seed.
  if (body.action === "flag_and_seed") {
    const gate = await requireSuperAdmin(deps, req);
    if (!gate.ok) return gate.response;

    // Blast-radius guard: flag_and_seed FLAGS + WIPES + SEEDS, so it must only ever run
    // on a freshly provisioned org. provision-org's starter catalog is only
    // casts/cities/skills, so the presence of any shows, artists, or bookings means this
    // is a real (or already-seeded) org — refuse rather than wipe it. Checking bookings
    // alone was insufficient once flag_and_seed started wiping.
    for (const table of ["shows", "artists", "bookings"] as const) {
      const { data: rows, error: chkErr } = await deps.admin.from(table).select("id").eq("org_id", orgId).limit(1);
      if (chkErr) return json({ error: chkErr.message }, 500);
      if (rows && (rows as unknown[]).length > 0) return json({ error: "org_not_empty" }, 409);
    }

    // Flag the org first (checked): if this fails, seed_demo_org's is_demo guard would
    // reject anyway, so surface it directly instead of failing obscurely downstream.
    const { error: flagErr } = await deps.admin.from("organizations").update({ is_demo: true }).eq("id", orgId);
    if (flagErr) return json({ error: flagErr.message }, 500);
    // Enable hire_orders and run_of_show (checked): a silent failure here would leave a demo org that
    // looks seeded but has its modules dark, which is confusing to debug.
    const { error: entErr } = await deps.admin.from("org_entitlements").upsert(
      [
        { org_id: orgId, feature: "hire_orders", enabled: true },
        { org_id: orgId, feature: "run_of_show", enabled: true },
      ],
      { onConflict: "org_id,feature" },
    );
    if (entErr) return json({ error: entErr.message }, 500);

    // provision-org already ran seed_org_starter_catalog on this org, so clear that
    // generic starter catalog before seeding the curated demo dataset — otherwise the
    // two mix and the demo shows a polluted catalog. Safe now: is_demo=true (satisfies
    // wipe_demo_org's guard) and the bookings guard above proved the org is fresh.
    const { error: wipeErr } = await deps.admin.rpc("wipe_demo_org", { p_org: orgId });
    if (wipeErr) return json({ error: wipeErr.message }, 500);

    const { error: seedErr } = await seedDemoOrg({
      p_org: orgId,
      p_volume: volume,
      p_actor: gate.userId ?? undefined,
      p_lang: lang,
    });
    if (seedErr) return json({ error: seedErr.message }, 500);
    return json({ ok: true });
  }

  // The destructive/seed actions are org-admin (super-admins pass too via requireOrgRole's fallback).
  const gate = await requireOrgRole(deps, req, orgId, ["admin"]);
  if (!gate.ok) return gate.response;

  // Re-assert the flag at the edge (defense in depth on top of the RPC guard).
  if (!(await assertDemoOrg(deps, orgId))) return json({ error: "not_a_demo_org" }, 400);

  if (body.action === "wipe" || body.action === "reset") {
    const { error } = await deps.admin.rpc("wipe_demo_org", { p_org: orgId });
    if (error) return json({ error: error.message }, 500);
    // wipe_demo_org clears tenant rows but cannot touch storage (a protect_delete
    // trigger forbids direct SQL deletes of storage.objects), so remove the org's
    // hire-order PDFs via the Storage API here so they don't accumulate across re-seeds.
    await removeOrgHireOrderPdfs(deps, orgId);
  }
  if (body.action === "reset") {
    const { error } = await seedDemoOrg({
      p_org: orgId,
      p_volume: volume,
      p_actor: gate.userId ?? undefined,
      p_lang: lang,
    });
    if (error) return json({ error: error.message }, 500);
    // A "restart for a new prospect" Reset also clears the rep's walkthrough position:
    // seed_demo_org's demo_state upsert only touches volume, and wipe_demo_org leaves the
    // row alone, so scene/sim_now/prospect_label would otherwise persist across the reseed.
    // The rail's volume toggle omits reset_state, keeping the rep's place.
    if (body.reset_state) {
      const { error: stateErr } = await deps.admin
        .from("demo_state")
        .update({ current_scene_id: null, sim_now: null, prospect_label: null })
        .eq("org_id", orgId);
      if (stateErr) return json({ error: stateErr.message }, 500);
    }
  }

  // `cue` drives the guided demo tour: DB-mutation cues go through run_demo_cue
  // (Task 2); issue_hire_order is a separate action on generate-hire-orders.
  if (body.action === "cue") {
    const cueId = body.cue_id;
    if (cueId === "issue_hire_order") return issueHireOrderCue(deps, req, orgId);
    if (!cueId || !DB_CUES.includes(cueId)) return json({ error: "unknown_cue" }, 400);
    // run_demo_cue's generated args/return predate the 4-arg jsonb version: cast at the call.
    const rpc = deps.admin.rpc as unknown as (
      fn: string,
      args: RunDemoCueArgs,
    ) => Promise<{ data: RunDemoCueResult | null; error: { message: string } | null }>;
    const { data, error } = await rpc.call(deps.admin, "run_demo_cue", {
      p_org: orgId,
      p_cue: cueId,
      p_actor: gate.userId ?? undefined,
      p_lang: lang,
    });
    if (error) return json({ error: error.message }, 500);
    const affected = data?.affected ?? 0;
    return json(affected > 0 ? { ok: true, affected } : { ok: true, affected: 0, reason: "already_done" });
  }

  if (body.action === "link_create") {
    const { data, error } = await deps.admin
      .from("demo_sandbox_links")
      .insert({ org_id: orgId, created_by: gate.userId ?? null })
      .select("token, expires_at")
      .single();
    if (error) return json({ error: error.message }, 500);
    const row = data as unknown as { token: string; expires_at: string };
    return json({ ok: true, token: row.token, expires_at: row.expires_at });
  }

  if (body.action === "link_revoke") {
    const token = body.token;
    if (!token) return json({ error: "bad_request" }, 400);
    const { error } = await deps.admin
      .from("demo_sandbox_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("org_id", orgId)
      .eq("token", token)
      .is("revoked_at", null);
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  return json({ ok: true });
}

interface DraftHireOrderRow {
  id: string;
  artist_id: string | null;
  status?: string;
}

interface IssueOrdersResult {
  issued?: string[];
  failed?: Array<{ order_id: string; issues: string[] }>;
}

/**
 * The `issue_hire_order` cue: find (or synchronously create) an issuable, artist
 * -linked draft hire order for the demo org and issue it, landing a real ISSUED
 * PDF in the demo outbox (Phase 1's send-transactional-email divert), without
 * depending on the async `dispatch_hire_order_drafts` DB trigger (fired by the
 * `fill_date` cue) having already landed.
 *
 * generate-hire-orders' `issue` action 400s on an empty `order_ids` (see
 * issueOrders in generate-hire-orders/index.ts) — the original bug here was
 * calling it with none at all. The seed's HO-DEMO-0001 draft is deliberately
 * UNLINKED (no artist_id/show_date_id, no recipient_email — see
 * 20260816205135_demo_mode_seed_rpcs.sql) so it can never pass
 * generate-hire-orders' orderReadyIssues gate; only a real artist-linked draft
 * (created by fill_date's auto-draft trigger, or synchronously below) is
 * issuable, so linked-ness is exactly what distinguishes a usable draft.
 *
 * Both internal generate-hire-orders calls forward the CALLING admin's own
 * Bearer JWT (already verified admin-of-this-org by requireOrgRole above)
 * rather than demo-ops's own service-role bearer: generate-hire-orders has no
 * `isServiceRole` bypass on its draft/issue actions (unlike open-offer-tier), so
 * a bare service-role call 401s on its requireOrgRole gate — confirmed against
 * the local stack.
 */
async function issueHireOrderCue(deps: Deps, req: Request, orgId: string): Promise<Response> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const headers = authHeader ? { Authorization: authHeader } : undefined;

  // The cue works only on the date the fill cue targets, so "Issue contract"
  // before "Fill the date" can never touch the seed's other fully_filled dates.
  const { data: stateRow } = await deps.admin
    .from("demo_state")
    .select("cue_targets")
    .eq("org_id", orgId)
    .maybeSingle();
  const targets = (stateRow as { cue_targets?: Record<string, string | null> | null } | null)?.cue_targets;
  const fillDateId = targets?.fill_date ?? null;
  if (!fillDateId) return json({ ok: true, affected: 0, reason: "needs_prior_cue" });

  const { data: dateRow } = await deps.admin
    .from("show_dates")
    .select("id, status")
    .eq("org_id", orgId)
    .eq("id", fillDateId)
    .maybeSingle();
  if ((dateRow as { status?: string } | null)?.status !== "fully_filled") {
    return json({ ok: true, affected: 0, reason: "needs_prior_cue" });
  }

  const fetchOrders = async (): Promise<DraftHireOrderRow[]> => {
    const { data } = await deps.admin
      .from("hire_orders")
      .select("id, artist_id, status")
      .eq("org_id", orgId)
      .eq("show_date_id", fillDateId)
      .order("created_at", { ascending: true });
    return (data ?? []) as unknown as DraftHireOrderRow[];
  };
  const firstLinkedDraft = (rows: DraftHireOrderRow[]): string | null =>
    rows.find((r) => r.status === "draft" && r.artist_id !== null)?.id ?? null;

  const existing = await fetchOrders();
  let orderId = firstLinkedDraft(existing);

  if (!orderId) {
    if (existing.length > 0) {
      // Done only when every order for the target date is past draft.
      if (existing.every((r) => r.status !== "draft")) {
        return json({ ok: true, affected: 0, reason: "already_done" });
      }
      // A draft remains that this cue cannot issue (no artist link, so no
      // recipient: it would fail generate-hire-orders' readiness gate). Say so
      // as an error the rail shows, rather than claiming the cue already ran or
      // drafting more orders beside it.
      return json({ error: "draft_not_issuable" }, 409);
    }

    // No orders yet: the async auto-draft trigger from `fill_date` may not have
    // landed. Draft synchronously from the target date.
    const { data: draftData, error: draftErr } = await deps.invokeFunction(
      "generate-hire-orders",
      { action: "draft", org_id: orgId, show_date_id: fillDateId, notify: true },
      headers,
    );
    if (draftErr) return json({ error: (draftErr as Error).message }, 500);
    // draftOrders returns the ids it created; use the first authoritatively rather than
    // re-querying for it. Fall back to a re-query only if the body carried none.
    const created = (draftData as { created?: string[] } | null)?.created ?? [];
    orderId = created[0] ?? firstLinkedDraft(await fetchOrders());
  }

  if (!orderId) {
    // Nothing issuable yet (the draft has not landed): a no-op, not a hard failure.
    return json({ ok: true, affected: 0, reason: "needs_prior_cue" });
  }

  const { data, error } = await deps.invokeFunction(
    "generate-hire-orders",
    { action: "issue", org_id: orgId, order_ids: [orderId] },
    headers,
  );
  if (error) return json({ error: (error as Error).message }, 500);

  const result = data as IssueOrdersResult | null;
  if (result?.issued?.includes(orderId)) {
    // The rail's success toast names the order and who it went to ("Sent HO-... to
    // Mara."). Best-effort: a failed lookup still reports the issue, just without
    // the names. The artist's display name only, never their email address.
    const { data: orderRow } = await deps.admin
      .from("hire_orders")
      .select("order_no, artist_id")
      .eq("id", orderId)
      .maybeSingle();
    const order = orderRow as { order_no?: string | null; artist_id?: string | null } | null;
    let recipientName: string | null = null;
    if (order?.artist_id) {
      const { data: artistRow } = await deps.admin
        .from("artists")
        .select("name")
        .eq("id", order.artist_id)
        .maybeSingle();
      recipientName = (artistRow as { name?: string | null } | null)?.name ?? null;
    }
    return json({
      ok: true,
      affected: 1,
      order_id: orderId,
      order_no: order?.order_no ?? null,
      recipient_name: recipientName,
    });
  }
  const issues = result?.failed?.find((f) => f.order_id === orderId)?.issues;
  return json({ error: issues?.join(",") ?? "issue_failed" }, 500);
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
