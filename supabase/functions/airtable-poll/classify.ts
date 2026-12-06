/** Pure Airtable record classification + dry-run plan aggregation for airtable-poll.
 *  No DB, no fetch: the sync (index.ts syncOrg) and the dry run both feed from here. */
import { buildCityKey, buildProgramKey } from "../_shared/airtableKey.ts";
import { isCancelledStatus } from "../_shared/airtableStatus.ts";
import type { PlannedCity, PlannedRow, PlannedShow, SheetImportPlan, Skip } from "../_shared/seasonPlan.ts";

/** Which Airtable field feeds each ShowFlow field (per-org, from app_settings.airtable_field_map). */
export interface FieldMap {
  date?: string | null;
  program?: string | null;
  sub_program?: string | null;
  city?: string | null;
  venue?: string | null;
  session_1?: string | null;
  session_2?: string | null;
  session_3?: string | null;
  /** Airtable single-select field name whose value signals cancellation. */
  status_field?: string | null;
  /** The option string on status_field that means "cancelled". */
  cancelled_value?: string | null;
  /** Airtable field name holding the cancellation reason text. */
  cancellation_reason_field?: string | null;
}

/** recordId → display name maps for linked-record (multipleRecordLinks) fields. */
export interface LinkMaps { venue?: Map<string, string>; city?: Map<string, string> }

/** Extract HH:MM from an Airtable time/ISO value; null when absent/unparseable. */
export function parseTime(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const m = String(raw).match(/T?(\d{2}:\d{2})(:\d{2})?/);
  return m ? m[1] : null;
}

/** Resolve an Airtable cell to display name(s). With a linkMap (multipleRecordLinks field), record
 *  IDs → names (unknown IDs dropped). Without one (text/select), values pass through as strings. */
export function resolveNames(raw: unknown, linkMap?: Map<string, string>): string[] {
  if (raw == null) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  const out: string[] = [];
  for (const v of arr) {
    if (linkMap) {
      if (typeof v === "string" && linkMap.has(v)) out.push(linkMap.get(v)!);
    } else if (typeof v === "string" || typeof v === "number") {
      out.push(String(v));
    }
  }
  return out;
}

/** One Airtable record reduced to the values the sync and the dry run act on.
 *  `programKey` / `subProgram` are null when the record carries no program at all
 *  (the sync then holds it as an unlinked program). `date` is the raw Airtable value. */
export type ClassifiedRecord =
  | { kind: "skip"; code: "missing_date" }
  | {
    kind: "row"; date: string; programKey: string | null; program: string | null; subProgram: string | null;
    legacyKey: string | null; cityKey: string | null; cityName: string | null; venue: string | null;
    session_1: string | null; session_2: string | null; session_3: string | null; cancelled: boolean; cancellationReason: string | null;
  };

/** Pure field extraction for one Airtable record (date, program keys, city, sessions, venue, cancel status). */
export function classifyAirtableRecord(fields: Record<string, unknown>, fieldMap: FieldMap, linkMaps: LinkMaps): ClassifiedRecord {
  // Airtable date fields arrive as ISO strings; the raw field value is unknown.
  const dateValue = fieldMap.date ? (fields[fieldMap.date] as string | null | undefined) ?? null : null;
  if (!dateValue) return { kind: "skip", code: "missing_date" };

  const subProgramRaw = fieldMap.sub_program ? fields[fieldMap.sub_program] ?? null : null;
  const subProgram = subProgramRaw == null ? null : String(subProgramRaw);
  const programRaw = fieldMap.program ? fields[fieldMap.program] ?? null : null;
  const program = programRaw == null ? null : (String(programRaw).trim() || null);

  // Composite grain (ADR-0010): program present → "program|sub_program"; else sub_program alone.
  const programKey = buildProgramKey(program, subProgram);
  const legacyKey = buildProgramKey(null, subProgram);

  const cityNames = fieldMap.city ? resolveNames(fields[fieldMap.city], linkMaps.city) : [];
  const cityName = cityNames[0] ?? null;
  const venueNames = fieldMap.venue ? resolveNames(fields[fieldMap.venue], linkMaps.venue) : [];
  const statusRaw = fieldMap.status_field ? fields[fieldMap.status_field] ?? null : null;
  const reason = fieldMap.cancellation_reason_field ? (fields[fieldMap.cancellation_reason_field] ?? null) : null;

  return {
    kind: "row",
    date: dateValue,
    programKey,
    program,
    subProgram,
    legacyKey,
    cityKey: buildCityKey(cityName),
    cityName,
    venue: venueNames.length ? venueNames.join(", ") : null,
    session_1: fieldMap.session_1 ? parseTime(fields[fieldMap.session_1]) : null,
    session_2: fieldMap.session_2 ? parseTime(fields[fieldMap.session_2]) : null,
    session_3: fieldMap.session_3 ? parseTime(fields[fieldMap.session_3]) : null,
    cancelled: isCancelledStatus(statusRaw, fieldMap.cancelled_value),
    cancellationReason: reason == null ? null : String(reason),
  };
}

/** The org's catalog as the dry run sees it (key → id), plus the already-imported record ids. */
export interface AirtableCatalog { showByKey: Map<string, string>; cityByKey: Map<string, string>; existingRecordIds: Set<string> }

/** Aggregate classified records into a SheetImportPlan (the dry-run preview). Pure.
 *  Unknown shows/cities are not skips here: they appear as new (showId/cityId null),
 *  because the onboarding confirm creates them first. Airtable has no duplicate rows
 *  (every record has its own id), so there is no duplicate_row skip. Past dates are kept:
 *  the sync imports them too, and the preview must show what the sync will write.
 *  A record with a program but a blank sub-program only imports when a show is already
 *  keyed by the program alone (the confirm never creates program-only shows), so an
 *  unresolved one is a missing_show skip, matching the sync's hold. */
export function planFromClassified(
  records: Array<{ id: string; result: ClassifiedRecord }>,
  catalog: AirtableCatalog,
): SheetImportPlan {
  const shows = new Map<string, PlannedShow>();
  const cities = new Map<string, PlannedCity>();
  const venues: string[] = [];
  const rows: PlannedRow[] = [];
  const skips: Skip[] = [];

  records.forEach(({ id, result }, i) => {
    const rowIndex = i + 1;
    if (result.kind === "skip") { skips.push({ rowIndex, code: result.code }); return; }
    // Airtable dates may be YYYY-MM-DD or a datetime string.
    const date = String(result.date).slice(0, 10);
    if (!result.programKey) { skips.push({ rowIndex, code: "missing_show" }); return; }

    // Same resolution as the sync: composite key first, then the legacy sub-program-only key.
    const showId = catalog.showByKey.get(result.programKey)
      ?? (result.legacyKey ? catalog.showByKey.get(result.legacyKey) : undefined)
      ?? null;
    if (!showId && !result.subProgram?.trim()) { skips.push({ rowIndex, code: "missing_show" }); return; }
    const show = shows.get(result.programKey) ?? {
      key: result.programKey, program: result.program ?? "", subProgram: result.subProgram?.trim() || null, showId, dateCount: 0,
    };
    show.dateCount += 1;
    shows.set(result.programKey, show);

    if (result.cityKey && !cities.has(result.cityKey)) {
      cities.set(result.cityKey, { key: result.cityKey, name: result.cityName ?? result.cityKey, cityId: catalog.cityByKey.get(result.cityKey) ?? null });
    }
    if (result.venue && !venues.includes(result.venue)) venues.push(result.venue);

    rows.push({
      rowIndex, showKey: result.programKey, cityKey: result.cityKey, date,
      session_1: result.session_1, session_2: result.session_2, session_3: result.session_3,
      venue: result.venue, existing: catalog.existingRecordIds.has(id),
    });
  });

  const updatedDates = rows.filter((r) => r.existing).length;
  return {
    rowsRead: records.length, shows: [...shows.values()], cities: [...cities.values()], venues,
    rows, skips, newDates: rows.length - updatedDates, updatedDates,
  };
}
