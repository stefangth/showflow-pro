import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { SheetDateRaw } from "@/lib/sheetImport/mapRows";
import type { SheetImportResult } from "@/data/sheetImport";
import type { ArtistListPreview, SeasonPlan } from "@/lib/seasonImport/preview";
import { fetchPublicSheetCsv } from "@/data/remoteSheet";
import { parseSheet } from "@/lib/artistImport/parseSheet";
import { guessMapping } from "@/lib/artistImport/guessMapping";
import { buildImportRows, type ImportRow } from "@/lib/artistImport/buildImportRows";
import { bulkImportArtists, type BulkImportResult } from "@/data/artistImport";
import { planProgramImport, planCityReconciliation, type ProgramPair, type CityRowLike } from "@/data/airtableMapping";
import { importShowsFromOptions, upsertOrgSetting } from "@/data/settings";
import { importCitiesFromOptions, linkCityAirtableKey } from "@/data/cities";
import { triggerAirtableSyncNow } from "@/data/airtableSync";

export type SheetSeasonResult = SheetImportResult & { created_shows: number; created_cities: number };

const SEASON_FLAGS = { create_missing: true, skip_past: true } as const;

/** Dry run: what importing these sheet rows would do. Writes nothing. */
export async function previewSheetSeason(
  client: SupabaseClient<Database>,
  orgId: string,
  rows: SheetDateRaw[],
): Promise<SeasonPlan> {
  const { data, error } = await client.functions.invoke("import-sheet-dates", {
    body: { org_id: orgId, rows, dry_run: true, ...SEASON_FLAGS },
  });
  if (error) throw error;
  return (data as { plan: SeasonPlan }).plan;
}

/** Import the sheet rows, creating missing shows and cities and skipping past dates. */
export async function commitSheetSeason(
  client: SupabaseClient<Database>,
  orgId: string,
  rows: SheetDateRaw[],
): Promise<SheetSeasonResult> {
  const { data, error } = await client.functions.invoke("import-sheet-dates", {
    body: { org_id: orgId, rows, ...SEASON_FLAGS },
  });
  if (error) throw error;
  return data as SheetSeasonResult;
}

/** Dry run of the Airtable poll: what the first sync would bring in. Writes nothing. */
export async function previewAirtableSeason(
  client: SupabaseClient<Database>,
  orgId: string,
): Promise<SeasonPlan> {
  const { data, error } = await client.functions.invoke("airtable-poll", {
    body: { org_id: orgId, dry_run: true },
  });
  if (error) throw error;
  return (data as { plan: SeasonPlan }).plan;
}

/** Create the plan's new shows and cities, turn Airtable sync on, then run the first sync. */
export async function commitAirtableSeason(
  client: SupabaseClient<Database>,
  orgId: string,
  plan: SeasonPlan,
  existingShows: Array<{ sub_program: string | null; airtable_program_key: string | null }>,
  existingCities: CityRowLike[],
): Promise<void> {
  const pairs: ProgramPair[] = plan.shows
    .filter((s) => s.showId === null && (s.subProgram || s.program))
    .map((s) => ({ program: s.program, sub_program: s.subProgram ?? "" }));
  const showRows = planProgramImport(pairs, existingShows);
  await importShowsFromOptions(client, orgId, showRows);

  const cityNames = plan.cities.filter((c) => c.cityId === null).map((c) => c.name);
  const cityPlan = planCityReconciliation(cityNames, existingCities);
  for (const l of cityPlan.toLink) await linkCityAirtableKey(client, l.cityId, l.key);
  await importCitiesFromOptions(client, orgId, cityPlan.toCreate);

  await upsertOrgSetting(client, orgId, "airtable_sync_enabled", true);
  await triggerAirtableSyncNow(client, orgId);
}

/** Read a published artist sheet and classify each row against the artists already in the org. */
export async function previewArtistList(
  client: SupabaseClient<Database>,
  orgId: string,
  url: string,
  existingEmails: Iterable<string>,
): Promise<ArtistListPreview> {
  const csv = await fetchPublicSheetCsv(client, url, orgId);
  const parsed = await parseSheet(csv, "csv");
  const rows = buildImportRows(parsed.rows, guessMapping(parsed.headers), existingEmails);
  return {
    newCount: rows.filter((r) => r.status === "new").length,
    alreadyHere: rows.filter((r) => r.status === "skipped_existing").length,
    errors: rows.filter((r) => r.status === "error").length,
    rows,
  };
}

/** Create the new artists. No invites are sent. */
export async function commitArtistList(
  client: SupabaseClient<Database>,
  orgId: string,
  rows: ImportRow[],
): Promise<BulkImportResult[]> {
  const chosen = rows.filter((r) => r.status === "new");
  return bulkImportArtists(client, {
    orgId,
    rows: chosen.map((r) => ({
      index: r.index, name: r.values.name, email: r.values.email, phone: r.values.phone, bio: r.values.bio,
    })),
  });
}
