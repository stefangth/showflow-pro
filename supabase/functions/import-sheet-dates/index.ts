import { preflight, json } from "../_shared/http.ts";
import { hasAskedAnyone } from "../_shared/firstAsk.ts";
import { requireOrgRole } from "../_shared/auth.ts";
import { requireFeature } from "../_shared/entitlements.ts";
import { requireCapability } from "../_shared/capabilities.ts";
import { resolveBookingFlow } from "../_shared/bookingFlow.ts";
import { buildProgramKey, buildCityKey } from "../_shared/airtableKey.ts";
import { planSheetImport, type SheetCatalog, type SheetDateRaw, type Skip } from "../_shared/seasonPlan.ts";
import { dateKeyIn, safeZone } from "../_shared/timeZones.ts";
import type { Json, TablesInsert } from "../_shared/database.types.ts";
import { realDeps, type Deps } from "../_shared/deps.ts";

/** Max concurrent open-offer-tier invocations per batch (mirrors airtable-poll). */
const OFFER_TIER_BATCH_SIZE = 10;

/** A row resolved against the org catalog, ready for `import_sheet_dates`. */
interface ResolvedRow {
  show_id: string;
  date: string;
  city_id: string | null;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  venue: string | null;
}

type RecordAction = "imported_new" | "updated" | "held_unresolved";
interface RecordOutcome {
  action: RecordAction;
  show_date_id: string | null;
  reason: string | null;
  raw_fields: Record<string, unknown>;
  /** Synthetic per-row identifier (sheets have no natural record id like Airtable). */
  row_ref: string;
}

async function openOfferTierBatch(deps: Deps, ids: string[]): Promise<number> {
  let opened = 0;
  for (let i = 0; i < ids.length; i += OFFER_TIER_BATCH_SIZE) {
    const batch = ids.slice(i, i + OFFER_TIER_BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((id) => deps.invokeFunction("open-offer-tier", { show_date_id: id, tier: 1 })),
    );
    for (const result of results) {
      if (result.status === "fulfilled") {
        if (result.value.error) console.error("import-sheet-dates: open-offer-tier failed", { error: result.value.error });
        else opened += 1;
      } else {
        console.error("import-sheet-dates: open-offer-tier threw", { reason: result.reason });
      }
    }
  }
  return opened;
}

/**
 * Google Sheet -> show_dates importer. Reduced-scope mirror of airtable-poll's `syncOrg`:
 * ONE org, client-already-parsed rows (no CSV fetch here, no SSRF concern), and matched
 * against the catalog by plain (program, sub_program) / city name instead of the
 * Airtable-linked-key columns.
 *
 * Auth: JWT-only (producer or admin of `org_id`; super-admins pass via requireOrgRole).
 * No X-Cron-Secret path this phase — this is a user-triggered import, never a cron.
 */
/** A season is a few hundred dates; this cap keeps a bad paste from tying up the function. */
const MAX_ROWS = 5000;

/** Longest accepted text field; these strings can become show and city names. */
const MAX_FIELD_LENGTH = 200;

const TEXT_FIELDS = ["program", "subProgram", "date", "city", "session_1", "session_2", "session_3", "venue"] as const;

/**
 * Every row is an object with a unique integer rowIndex (the planner keys on it), and
 * every text field is a string of at most MAX_FIELD_LENGTH, null or absent.
 */
function rowsWellFormed(rows: unknown[]): rows is SheetDateRaw[] {
  const seen = new Set<number>();
  for (const r of rows) {
    if (r === null || typeof r !== "object" || Array.isArray(r)) return false;
    const idx = (r as { rowIndex?: unknown }).rowIndex;
    if (typeof idx !== "number" || !Number.isInteger(idx) || seen.has(idx)) return false;
    seen.add(idx);
    for (const f of TEXT_FIELDS) {
      const v = (r as Record<string, unknown>)[f];
      if (v !== undefined && v !== null && typeof v !== "string") return false;
      if (typeof v === "string" && v.length > MAX_FIELD_LENGTH) return false;
    }
  }
  return true;
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return preflight();
  const admin = deps.admin;

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  let body: { org_id?: string; rows?: SheetDateRaw[]; dry_run?: boolean; create_missing?: boolean; skip_past?: boolean } = {};
  try { body = await req.json(); } catch { /* empty/invalid body -> handled below */ }
  const orgId = body?.org_id;
  const rows = body?.rows ?? [];
  if (!orgId) return json({ error: "org_id required" }, 400);
  if (!Array.isArray(rows)) return json({ error: "rows must be an array" }, 400);
  if (rows.length > MAX_ROWS) return json({ error: "too_many_rows", max: MAX_ROWS }, 400);
  if (!rowsWellFormed(rows)) return json({ error: "invalid_rows" }, 400);

  const auth = await requireOrgRole(deps, req, orgId, ["producer", "admin"]);
  if (!auth.ok) return auth.response;

  const featureGate = await requireFeature(deps, orgId, "booking_flow");
  if (featureGate) return featureGate;

  const createMissing = body.create_missing === true;
  // "Past" is judged in each date's zone: a catalog city's own zone when it has one
  // (filled into todayByCityKey by loadCatalog), else the workspace zone.
  const now = deps.now();
  const { data: orgZoneRaw, error: orgZoneErr } = await admin.rpc("org_time_zone", { p_org: orgId });
  if (orgZoneErr) console.error("import-sheet-dates: org_time_zone failed, using Europe/Berlin", { error: orgZoneErr.message });
  const orgZone = safeZone(typeof orgZoneRaw === "string" ? orgZoneRaw : null);
  const todayByCityKey = new Map<string, string>();
  const planOpts = { skipPast: body.skip_past === true, today: dateKeyIn(orgZone, now), todayByCityKey };

  // ── Catalog lookup maps: plain (program, sub_program) / city name, lowercased. Re-read
  //    after creating missing shows/cities so the final plan resolves their new ids. ──
  // Catalog reads cap at 10000 rows each (far above the 50 shows / multi-venue scale
  // target). Past the cap, unseen records would plan as new, so raise it with the scale.
  const loadCatalog = async (): Promise<SheetCatalog> => {
    const { data: showsRaw } = await admin.from("shows").select("id, program, sub_program").eq("org_id", orgId).limit(10000);
    const showByKey = new Map<string, string>();
    for (const s of (showsRaw ?? []) as Array<{ id: string; program: string | null; sub_program: string | null }>) {
      const key = buildProgramKey((s.program ?? "").toLowerCase(), (s.sub_program ?? "").toLowerCase());
      if (key) showByKey.set(key, s.id);
    }
    const { data: citiesRaw } = await admin.from("cities").select("id, name, time_zone").eq("org_id", orgId).limit(10000);
    const cityByKey = new Map<string, string>();
    todayByCityKey.clear();
    for (const c of (citiesRaw ?? []) as Array<{ id: string; name: string | null; time_zone?: string | null }>) {
      const key = buildCityKey(c.name);
      if (key) {
        cityByKey.set(key, c.id);
        if (c.time_zone) todayByCityKey.set(key, dateKeyIn(safeZone(c.time_zone, orgZone), now));
      }
    }
    // Existing sheet-sourced show_dates, keyed `${show_id}|${date}` (date normalized to YYYY-MM-DD).
    const { data: existingSheetDatesRaw } = await admin
      .from("show_dates").select("show_id, date")
      .eq("org_id", orgId).eq("source", "sheet").limit(10000);
    const existingDateKeys = new Set<string>();
    for (const r of (existingSheetDatesRaw ?? []) as Array<{ show_id: string; date: string }>) {
      existingDateKeys.add(`${r.show_id}|${String(r.date).slice(0, 10)}`);
    }
    return { showByKey, cityByKey, existingDateKeys };
  };

  let catalog = await loadCatalog();
  let plan = planSheetImport(rows, catalog, { createMissing, ...planOpts });

  // Dry run: the plan only, no writes of any kind.
  // The dry run echoes the caller's own rows back, so it must stay behind the auth and
  // booking_flow gates above. It writes nothing.
  if (body.dry_run === true) return json({ plan });

  // create_missing writes to the catalog, so a producer also needs the matching rights
  // (mirrors airtable-poll: admins bypass outright, super-admins pass the admin check).
  // Checked before any write, so a refusal leaves nothing behind.
  if (createMissing) {
    const needsShows = plan.shows.some((s) => !s.showId);
    const needsCities = plan.cities.some((c) => !c.cityId);
    if (needsShows || needsCities) {
      // The caller already passed requireOrgRole(producer, admin) above, so anyone who
      // is not an admin here is a producer, and the producer capabilities apply.
      const adminCheck = await requireOrgRole(deps, req, orgId, ["admin"]);
      if (!adminCheck.ok) {
        if (needsShows) {
          const gate = await requireCapability(deps, orgId, "producer_can_manage_productions");
          if (gate) return gate;
        }
        if (needsCities) {
          const gate = await requireCapability(deps, orgId, "producer_can_manage_cities");
          if (gate) return gate;
        }
      }
    }
  }

  const logMisconfig = async (detail: string) => {
    await admin.from("airtable_sync_log").insert({
      org_id: orgId, sync_type: "sheet_import", status: "error",
      records_processed: 0, imported_count: 0, new_count: 0, updated_count: 0, held_count: plan.skips.length,
      details: null, error_details: detail, synced_at: deps.now().toISOString(),
    });
  };

  let createdShows = 0, createdCities = 0;
  if (createMissing) {
    const newShows = plan.shows.filter((s) => !s.showId);
    const newCities = plan.cities.filter((c) => !c.cityId);
    if (newShows.length > 0) {
      const { error } = await admin.from("shows").insert(newShows.map((s) => ({
        org_id: orgId, program: s.program, sub_program: s.subProgram || null,
        status: "active", main_cast_slots: null, understudy_slots: null,
      })));
      if (error) { await logMisconfig(error.message); return json({ error: "import failed" }, 500); }
      createdShows = newShows.length;
    }
    if (newCities.length > 0) {
      const { error } = await admin.from("cities").insert(newCities.map((c) => ({ org_id: orgId, name: c.name })));
      if (error) { await logMisconfig(error.message); return json({ error: "import failed" }, 500); }
      createdCities = newCities.length;
    }
    if (createdShows + createdCities > 0) {
      catalog = await loadCatalog();
      plan = planSheetImport(rows, catalog, { createMissing: false, ...planOpts });
    }
  }

  // ── Plan -> RPC rows (kept) and held record-log outcomes (skipped). ──
  const resolvedRows: ResolvedRow[] = [];
  const heldOutcomes: RecordOutcome[] = [];
  // Parallel to resolvedRows, for the record log once the RPC result is known.
  const resolvedSources: Array<{ row: SheetDateRaw; row_ref: string; key: string }> = [];
  const rowByIndex = new Map<number, SheetDateRaw>();
  for (const r of rows) rowByIndex.set(r.rowIndex, r);

  const skipReason = (k: Skip): string => {
    switch (k.code) {
      case "missing_date": return "missing date";
      case "invalid_date": return `invalid date '${k.value}'`;
      case "past_date": return `past date '${k.value}'`;
      case "duplicate_row": return `duplicate of row ${k.duplicateOf}`;
      case "missing_show": return "missing program";
      case "unknown_show": return `program '${k.value}' not linked`;
      case "unknown_city": return `city '${k.value}' not linked`;
    }
  };
  for (const k of plan.skips) {
    heldOutcomes.push({
      action: "held_unresolved", show_date_id: null, reason: skipReason(k),
      raw_fields: (rowByIndex.get(k.rowIndex) ?? {}) as unknown as Record<string, unknown>,
      row_ref: `sheet-row-${k.rowIndex}`,
    });
  }
  for (const pr of plan.rows) {
    const showId = catalog.showByKey.get(pr.showKey);
    if (!showId) continue;
    const venue = pr.venue?.trim() || null;
    resolvedRows.push({
      show_id: showId, date: pr.date, city_id: pr.cityKey ? catalog.cityByKey.get(pr.cityKey) ?? null : null,
      session_1: pr.session_1, session_2: pr.session_2, session_3: pr.session_3, venue,
    });
    resolvedSources.push({
      row: rowByIndex.get(pr.rowIndex) as SheetDateRaw, row_ref: `sheet-row-${pr.rowIndex}`, key: `${showId}|${pr.date}`,
    });
  }

  const heldCount = heldOutcomes.length;

  let newCount = 0, updatedCount = 0;
  let newIds: string[] = [];
  const importOutcomes: RecordOutcome[] = [];

  if (resolvedRows.length > 0) {
    const { data: rpcResult, error: rpcError } = await admin.rpc("import_sheet_dates", {
      p_org: orgId,
      p_rows: resolvedRows as unknown as Json,
    });
    if (rpcError) {
      await logMisconfig(rpcError.message);
      return json({ error: "import failed" }, 500);
    }
    const result = rpcResult as { new_count?: number; updated_count?: number; new_ids?: string[] } | null;
    newCount = result?.new_count ?? 0;
    updatedCount = result?.updated_count ?? 0;
    newIds = result?.new_ids ?? [];

    // Reconcile which resolved row landed as new vs. updated, for the record-log
    // (the RPC returns counts + new_ids, not a per-row mapping). This select is
    // ONLY for logging — tier-1 opening below uses `newIds` from the RPC directly
    // (controller ruling), never this reconciliation.
    const newIdSet = new Set(newIds);
    const showIds = Array.from(new Set(resolvedRows.map((r) => r.show_id)));
    const dates = Array.from(new Set(resolvedRows.map((r) => r.date)));
    const { data: landedRaw } = await admin
      .from("show_dates").select("id, show_id, date")
      .eq("org_id", orgId).eq("source", "sheet")
      .in("show_id", showIds).in("date", dates);
    const landedByKey = new Map<string, string>();
    for (const r of (landedRaw ?? []) as Array<{ id: string; show_id: string; date: string }>) {
      landedByKey.set(`${r.show_id}|${r.date}`, r.id);
    }

    for (const src of resolvedSources) {
      const showDateId = landedByKey.get(src.key) ?? null;
      const action: RecordAction = showDateId && newIdSet.has(showDateId) ? "imported_new" : "updated";
      importOutcomes.push({
        action, show_date_id: showDateId, reason: null,
        raw_fields: src.row as unknown as Record<string, unknown>, row_ref: src.row_ref,
      });
    }
  }

  const outcomes = [...importOutcomes, ...heldOutcomes];
  const processed = rows.length;

  // ── Tier-1 offers for NEW dates only, gated on the org's booking flow (mirrors
  //    airtable-poll: all four switches, resolveBookingFlow already folds in the
  //    booking_flow entitlement check). ──
  let tiersOpened = 0;
  if (newIds.length > 0) {
    const flow = await resolveBookingFlow(admin, orgId);
    // Last conjunct: hold the automatic first round until the org has asked someone on purpose.
    if (flow.active && flow.auto_open_tier1 && flow.artist_acceptance && await hasAskedAnyone(admin, orgId, { onError: "closed" })) {
      tiersOpened = await openOfferTierBatch(deps, newIds);
    }
  }

  // ── sync-log observability (same column set as airtable-poll, sync_type="sheet_import"). ──
  const status = heldCount > 0 ? "partial" : "success";
  const details = { new: newCount, updated: updatedCount, held: heldCount, records_seen: processed };
  const { data: logRow, error: logError } = await admin.from("airtable_sync_log").insert({
    org_id: orgId,
    sync_type: "sheet_import",
    status,
    records_processed: processed,
    imported_count: newCount + updatedCount,
    new_count: newCount,
    updated_count: updatedCount,
    held_count: heldCount,
    details: details as Json,
    synced_at: deps.now().toISOString(),
  }).select("id").single();
  if (logError) console.error("import-sheet-dates: sync_log insert failed", { error: logError });
  const syncLogId = (logRow as { id?: string } | null)?.id ?? null;

  if (syncLogId && outcomes.length) {
    const recordRows = outcomes.map((o): Omit<TablesInsert<"airtable_sync_record_log">, "org_id"> => ({
      sync_log_id: syncLogId,
      airtable_record_id: o.row_ref,
      action: o.action,
      show_date_id: o.show_date_id,
      reason: o.reason,
      raw_fields: o.raw_fields as Json,
    }));
    await admin.from("airtable_sync_record_log").insert(recordRows as TablesInsert<"airtable_sync_record_log">[]);
  }

  return json({
    processed, new_dates: newCount, updated: updatedCount, held: heldCount, tiers_opened: tiersOpened,
    created_shows: createdShows, created_cities: createdCities, skips: plan.skips,
  });
}

if (import.meta.main) Deno.serve((req) => handle(req, realDeps()));
