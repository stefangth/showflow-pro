import type { SheetImportPlan, Skip } from "../../../supabase/functions/_shared/seasonPlan.ts";
import type { ImportRow } from "@/lib/artistImport/buildImportRows";

export type {
  SheetImportPlan, PlannedShow, PlannedCity, PlannedRow, Skip, SkipCode,
} from "../../../supabase/functions/_shared/seasonPlan.ts";

/** The plan a dry run returns. Shared with the edge functions: one definition, no client twin. */
export type SeasonPlan = SheetImportPlan;

export interface ArtistListPreview {
  newCount: number;
  alreadyHere: number;
  errors: number;
  rows: ImportRow[];
}

export interface PreviewSummary {
  shows: { total: number; new: number };
  dates: number;
  cities: { total: number; new: number };
  venues: number;
  artists: { total: number; alreadyHere: number } | null;
  skips: Skip[];
}

/** Count what an import would bring in, for the preview tiles. */
export function summarizePreview(plan: SeasonPlan, artists: ArtistListPreview | null): PreviewSummary {
  return {
    shows: { total: plan.shows.length, new: plan.shows.filter((s) => s.showId === null).length },
    dates: plan.newDates + plan.updatedDates,
    cities: { total: plan.cities.length, new: plan.cities.filter((c) => c.cityId === null).length },
    venues: plan.venues.length,
    artists: artists ? { total: artists.newCount + artists.alreadyHere, alreadyHere: artists.alreadyHere } : null,
    skips: plan.skips,
  };
}
