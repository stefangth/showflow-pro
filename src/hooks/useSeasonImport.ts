import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/AuthContext";
import { isDemoOrg } from "@/features/demo/demoAccess";
import { useCan, useResolvedCapabilities } from "@/hooks/useCapabilities";
import { useEntitlements } from "@/hooks/useEntitlements";
import { useSheetImport } from "@/hooks/useSheetImport";
import { useRailDismissed } from "@/components/setup/useRailDismissed";
import { fetchShowDateCount } from "@/data/showDates";
import { fetchShowsForLinking } from "@/data/settings";
import { fetchCitiesForLinking } from "@/data/cities";
import { fetchArtists } from "@/data/artists";
import {
  previewSheetSeason, commitSheetSeason, previewAirtableSeason, commitAirtableSeason,
  previewArtistList, commitArtistList,
} from "@/data/seasonImport";
import { isSampleOrg } from "@/lib/sample";
import { isSheetMapComplete, mapSheetRows, type SheetDateRaw } from "@/lib/sheetImport/mapRows";
import type { ArtistListPreview, SeasonPlan } from "@/lib/seasonImport/preview";

export type SeasonVia = "sheet" | "airtable";

/**
 * Whether the "Bring your season in" card shows on the Get running board. All must hold:
 * the viewer may manage productions and cities (the commit creates both), booking is on, the org is neither a shared sample nor
 * a demo org, the org has no show_dates yet, and this browser has not dismissed it.
 *
 * `inFlow` keeps the card up once the viewer has started the flow in this mount: the
 * commit creates dates, and the card must still show its done stage until reload.
 *
 * The date count shares its query key with `useBookingSetupStatus` (the source of
 * `BookingSetupStatus.hasAnyDates`), so the board pays for one read, not two.
 */
export function useSeasonImport(opts?: { inFlow?: boolean }): {
  visible: boolean;
  isLoading: boolean;
  /** The viewer may run an Airtable dry run (airtable-poll needs trigger_sync), so the
   *  card may offer Airtable. Admins always may. */
  canAirtable: boolean;
  dismiss: () => void;
} {
  const { currentOrg, hasRole } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const canProductions = useCan("manage_productions");
  // The commit creates missing cities too; import-sheet-dates refuses a producer without it.
  const canCities = useCan("manage_cities");
  // ConnectStep and MapStep only edit with configure_airtable (the sheet branch too), so a
  // viewer without it would reach a read-only dead end.
  const canConfigure = useCan("configure_airtable");
  const canSync = useCan("trigger_sync");
  const { isLoading: capsLoading } = useResolvedCapabilities();
  const { features, isLoading: entitlementsLoading } = useEntitlements();
  const [dismissed, dismiss] = useRailDismissed("seasonImport", orgId);

  const isAdmin = hasRole("admin");
  const roleOk = isAdmin || (hasRole("producer") && canProductions && canCities && canConfigure);
  // useCan falls back to registry defaults while capabilities load; wait for the real grants.
  const capsPending = !isAdmin && capsLoading;
  const orgOk = !!currentOrg && !isSampleOrg(currentOrg) && !isDemoOrg(currentOrg);
  const eligible = orgOk && roleOk && !capsPending && !entitlementsLoading && features.has("booking_flow");

  const count = useQuery({
    queryKey: ["show-dates", "count", orgId],
    enabled: eligible,
    queryFn: () => fetchShowDateCount(supabase, orgId),
  });

  const noDates = count.data === 0;
  const visible = eligible && !dismissed && (noDates || opts?.inFlow === true);
  const isLoading = entitlementsLoading || capsPending || (eligible && count.isLoading);
  return { visible, isLoading, canAirtable: isAdmin || canSync, dismiss };
}

/** Everything the season import commit touches: the catalog, the dates, the roster, and
 *  every board that reads them. Domain prefixes, per the invalidation rule. */
const COMMIT_KEYS = [
  "shows", "cities", "show-dates", "bookings", "artists", "eligibility", "eligible-artists", "artist-eligible-dates",
  "getrunning", "quick-start", "sheet-import", "airtable", "app-settings",
];

export interface SeasonPreviewData {
  plan: SeasonPlan;
  /** The mapped sheet rows the plan was built from; null for Airtable. */
  rows: SheetDateRaw[] | null;
}

export interface SeasonCommitInput {
  plan: SeasonPlan;
  rows: SheetDateRaw[] | null;
  artists: ArtistListPreview | null;
}

export interface SeasonCommitResult {
  /** Shows the import created; ones that already existed are not counted. */
  newShows: number;
  dates: number;
  skipped: number;
  artistsAdded: number | null;
  /** The dates went in but the artist list did not. Said on the done stage, not thrown:
   *  throwing would tell the viewer their season was not saved when it was. */
  artistsFailed: boolean;
}

/** The preview, artist check and commit actions behind the season import card. */
export function useSeasonImportActions(orgId: string, via: SeasonVia) {
  const qc = useQueryClient();
  const sheet = useSheetImport(via === "sheet" ? orgId : null);

  const preview = useMutation({
    mutationFn: async (): Promise<SeasonPreviewData> => {
      if (via === "airtable") return { plan: await previewAirtableSeason(supabase, orgId), rows: null };
      const { url, map } = sheet.settings;
      if (!url || !isSheetMapComplete(map)) throw new Error("sheet_not_ready");
      // Always re-read: "Check again" exists for a sheet the viewer just fixed.
      const parsed = await sheet.loadSheet(url);
      const rows = mapSheetRows(parsed, map);
      return { plan: await previewSheetSeason(supabase, orgId, rows), rows };
    },
  });

  const checkArtists = useMutation({
    mutationFn: async (url: string): Promise<ArtistListPreview> => {
      const existing = await fetchArtists(supabase, orgId);
      const emails = existing.map((a) => a.email).filter((e): e is string => !!e);
      return previewArtistList(supabase, orgId, url, emails);
    },
  });

  const commit = useMutation({
    mutationFn: async ({ plan, rows, artists }: SeasonCommitInput): Promise<SeasonCommitResult> => {
      let dates = plan.newDates + plan.updatedDates;
      if (via === "sheet") {
        const result = await commitSheetSeason(supabase, orgId, rows ?? []);
        dates = result.new_dates + result.updated;
      } else {
        const [shows, cities] = await Promise.all([
          fetchShowsForLinking(supabase, orgId),
          fetchCitiesForLinking(supabase, orgId),
        ]);
        await commitAirtableSeason(supabase, orgId, plan, shows, cities);
      }
      let artistsAdded: number | null = null;
      let artistsFailed = false;
      if (artists && artists.newCount > 0) {
        try {
          const res = await commitArtistList(supabase, orgId, artists.rows);
          artistsAdded = res.filter((r) => r.status === "created").length;
        } catch {
          artistsFailed = true;
        }
      }
      return { newShows: plan.shows.filter((sh) => sh.showId === null).length, dates, skipped: plan.skips.length, artistsAdded, artistsFailed };
    },
    onSuccess: () => Promise.all(COMMIT_KEYS.map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  });

  return { preview, checkArtists, commit, sheetLoading: via === "sheet" && sheet.isLoading };
}
