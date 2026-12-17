import { buildCityKey, buildProgramKey } from "./airtableKey.ts";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strict calendar-valid `YYYY-MM-DD` (round-trips through Date.UTC so rollovers like 02-30 fail). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const d0 = new Date(Date.UTC(y, m - 1, d));
  return d0.getUTCFullYear() === y && d0.getUTCMonth() === m - 1 && d0.getUTCDate() === d;
}

/** One client-mapped Google Sheet row (mirrors `SheetDateRaw` in src/lib/sheetImport/mapRows.ts). */
export interface SheetDateRaw {
  program: string;
  subProgram: string;
  date: string;
  city: string;
  session_1: string | null;
  session_2: string | null;
  session_3: string | null;
  venue: string | null;
  /** 1-based source row index. */
  rowIndex: number;
}

export type SkipCode = "missing_date" | "invalid_date" | "past_date" | "duplicate_row" | "missing_show" | "unknown_show" | "unknown_city";
export interface Skip { rowIndex: number; code: SkipCode; value?: string; duplicateOf?: number }
export interface PlannedShow { key: string; program: string; subProgram: string | null; showId: string | null; dateCount: number }
export interface PlannedCity { key: string; name: string; cityId: string | null }
export interface PlannedRow {
  rowIndex: number; showKey: string; cityKey: string | null; date: string;
  session_1: string | null; session_2: string | null; session_3: string | null; venue: string | null; existing: boolean;
}
export interface SheetImportPlan {
  rowsRead: number; shows: PlannedShow[]; cities: PlannedCity[]; venues: string[];
  rows: PlannedRow[]; skips: Skip[]; newDates: number; updatedDates: number;
}
export interface SheetCatalog { showByKey: Map<string, string>; cityByKey: Map<string, string>; existingDateKeys: Set<string> }
export interface PlanOpts {
  createMissing: boolean;
  skipPast: boolean;
  /** Today in the workspace zone (YYYY-MM-DD). */
  today: string;
  /**
   * Today per city key, for catalog cities with their own time zone (touring). A row
   * whose city is listed here is judged past against that day; every other row
   * (no city, a new city, a city without a zone) against `today`.
   */
  todayByCityKey?: Map<string, string>;
}

/** Date checks shared by every row: returns a skip, or null when the date is usable. */
function dateSkip(row: SheetDateRaw, date: string, opts: PlanOpts): Skip | null {
  if (!date) return { rowIndex: row.rowIndex, code: "missing_date" };
  if (!isValidIsoDate(date)) return { rowIndex: row.rowIndex, code: "invalid_date", value: date };
  if (opts.skipPast) {
    const cityKey = buildCityKey((row.city ?? "").trim());
    const today = (cityKey && opts.todayByCityKey?.get(cityKey)) || opts.today;
    if (date < today) return { rowIndex: row.rowIndex, code: "past_date", value: date };
  }
  return null;
}

/** Pure plan of a sheet import: resolves rows against the catalog, no DB or client. */
export function planSheetImport(rows: SheetDateRaw[], catalog: SheetCatalog, opts: PlanOpts): SheetImportPlan {
  const shows = new Map<string, PlannedShow>();
  const cities = new Map<string, PlannedCity>();
  const venues = new Set<string>();
  const seen = new Map<string, number>();
  const planned: PlannedRow[] = [];
  const skips: Skip[] = [];

  for (const row of rows) {
    const date = (row.date ?? "").trim();
    const early = dateSkip(row, date, opts);
    if (early) { skips.push(early); continue; }

    const program = (row.program ?? "").trim();
    const sub = (row.subProgram ?? "").trim();
    const showKey = buildProgramKey(program.toLowerCase(), sub.toLowerCase());
    if (!showKey) { skips.push({ rowIndex: row.rowIndex, code: "missing_show" }); continue; }

    const dupKey = `${showKey}|${date}`;
    const first = seen.get(dupKey);
    if (first !== undefined) { skips.push({ rowIndex: row.rowIndex, code: "duplicate_row", duplicateOf: first }); continue; }
    seen.set(dupKey, row.rowIndex);

    const showId = catalog.showByKey.get(showKey) ?? null;
    if (!showId && !opts.createMissing) {
      skips.push({ rowIndex: row.rowIndex, code: "unknown_show", value: sub ? `${program} / ${sub}` : program });
      continue;
    }
    const existing = !!showId && catalog.existingDateKeys.has(`${showId}|${date}`);

    const city = (row.city ?? "").trim();
    const cityKey = buildCityKey(city);
    const cityId = cityKey ? catalog.cityByKey.get(cityKey) ?? null : null;
    if (cityKey && !cityId && !existing && !opts.createMissing) {
      skips.push({ rowIndex: row.rowIndex, code: "unknown_city", value: city });
      continue;
    }

    const show = shows.get(showKey) ?? { key: showKey, program, subProgram: sub || null, showId, dateCount: 0 };
    show.dateCount += 1;
    shows.set(showKey, show);
    if (cityKey && !cities.has(cityKey)) cities.set(cityKey, { key: cityKey, name: city, cityId });
    const venue = row.venue?.trim() || null;
    if (venue) venues.add(venue);
    planned.push({
      rowIndex: row.rowIndex, showKey, cityKey, date,
      session_1: row.session_1, session_2: row.session_2, session_3: row.session_3, venue: row.venue, existing,
    });
  }

  const updatedDates = planned.filter((r) => r.existing).length;
  return {
    rowsRead: rows.length, shows: [...shows.values()], cities: [...cities.values()], venues: [...venues],
    rows: planned, skips, newDates: planned.length - updatedDates, updatedDates,
  };
}
