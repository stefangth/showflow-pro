import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
  type UseQueryResult,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";
import { runOfShowErrorKey, type RunOfShowErrorKey } from "@/lib/runOfShow/errors";
import { setRunOfShowLiveNotesColumn } from "@/data/runOfShowLive";
import { IDLE_POLL_SECONDS, pollIntervalMs } from "@/lib/runOfShow/live";
import { useServerOffset } from "@/hooks/useServerOffset";
import {
  fetchRunOfShow,
  fetchBookedArtistsForDate,
  fetchRunOfShowRowCount,
  fetchRunOfShowArtistNames,
  ensureRunOfShowSheet,
  insertRunOfShowRow,
  updateRunOfShowRow,
  setRunOfShowRowKind,
  setRunOfShowCell,
  deleteRunOfShowRow,
  reorderRunOfShowRows,
  updateRunOfShowColumn,
  updateRunOfShowBuiltinColumn,
  addRunOfShowColumn,
  moveRunOfShowColumn,
  removeRunOfShowColumn,
  setRowArtists,
  setRunOfShowRowDuration,
  setRunOfShowRowTimed,
  fetchRunOfShowSheetSummaries,
  clearRunOfShow,
  fetchRunOfShowCopySources,
  fetchRunOfShowSheetDate,
  copyRunOfShow,
  fetchRunOfShowVersions,
  fetchRunOfShowVersionState,
  saveRunOfShowVersion,
  restoreRunOfShowVersion,
  fetchRunOfShowShareLinks,
  createRunOfShowShareLink,
  updateRunOfShowShareLink,
  revokeRunOfShowShareLink,
  fetchRunOfShowPublicSnapshot,
  fetchRunOfShowTemplates,
  saveRunOfShowTemplate,
  updateRunOfShowTemplate,
  setRunOfShowTemplateDefault,
  deleteRunOfShowTemplate,
  fetchRunOfShowTemplateDates,
  copyRunOfShowFromTemplate,
  fetchRunOfShowSegments,
  saveRunOfShowSegment,
  renameRunOfShowSegment,
  deleteRunOfShowSegment,
  insertRunOfShowSegment,
  type RunOfShowPublicResult,
} from "@/data/runOfShow";

/** The sheet and its ordered rows for a show date, or null when none exists yet. */
export function useRunOfShow(showDateId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "date", showDateId],
    enabled: !!showDateId,
    queryFn: () => fetchRunOfShow(supabase, { showDateId: showDateId! }),
  });
}

/** Booked (soft_booked or confirmed) artists for the row artist picker. */
export function useBookedArtistsForDate(showDateId: string | null | undefined) {
  return useQuery({
    queryKey: ["bookings", "run-of-show-artists", showDateId],
    enabled: !!showDateId,
    queryFn: () => fetchBookedArtistsForDate(supabase, { showDateId: showDateId! }),
  });
}

/** Names of the artists linked on the sheet (also readable by a booked artist). */
export function useRunOfShowArtistNames(sheetId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "artist-names", sheetId],
    enabled: !!sheetId,
    queryFn: () => fetchRunOfShowArtistNames(supabase, { sheetId: sheetId! }),
  });
}

/** Row count behind the date's hard-delete guard. */
export function useRunOfShowRowCount(showDateId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "row-count", showDateId],
    enabled: !!showDateId,
    queryFn: () => fetchRunOfShowRowCount(supabase, { showDateId: showDateId! }),
  });
}

/** Which row a forbidden answer should be checked against, and the sheet query to refetch. */
type ForbiddenTarget = { showDateId: string; rowId: string };

/** Every mutation busts the whole `['run-of-show']` prefix, never a sub-key. */
export function useRunOfShowMutation<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
  options: {
    skipToastFor?: RunOfShowErrorKey[];
    invalidateOnError?: RunOfShowErrorKey[];
    /** Mutation cache lifetime. 0 for results that must not outlive their caller (a raw share token). */
    gcTime?: number;
    /**
     * The cell, duration and kind RPCs raise run_of_show_forbidden for a row that no longer
     * exists as well as for a missing right. Given the target, a forbidden error refetches the
     * sheet and toasts rowGone when the row is gone, else forbidden. It lives here, not in a
     * per-call callback, because TanStack drops per-call callbacks once the caller unmounts.
     */
    explainForbidden?: (args: TArgs) => ForbiddenTarget;
  } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    ...(options.gcTime !== undefined ? { gcTime: options.gcTime } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["run-of-show"] }),
    onError: async (e: unknown, args: TArgs) => {
      const key = runOfShowErrorKey(e);
      if (options.invalidateOnError?.includes(key)) void qc.invalidateQueries({ queryKey: ["run-of-show"] });
      if (key === "errors.forbidden" && options.explainForbidden) {
        const { showDateId, rowId } = options.explainForbidden(args);
        const queryKey = ["run-of-show", "date", showDateId];
        await qc.refetchQueries({ queryKey });
        const data = qc.getQueryData<{ rows: { id: string }[] } | null>(queryKey);
        const gone = !data || !data.rows.some((r) => r.id === rowId);
        toast.error(i18n.t(gone ? "runOfShow:errors.rowGone" : "runOfShow:errors.forbidden"));
        return;
      }
      if (options.skipToastFor?.includes(key)) return;
      toast.error(i18n.t(`runOfShow:${key}`));
    },
  });
}

type Args<T extends (c: typeof supabase, a: never) => unknown> = Parameters<T>[1];

export const useEnsureRunOfShowSheet = () =>
  useRunOfShowMutation((a: Args<typeof ensureRunOfShowSheet>) => ensureRunOfShowSheet(supabase, a));
export const useInsertRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof insertRunOfShowRow>) => insertRunOfShowRow(supabase, a));
export const useUpdateRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowRow>) => updateRunOfShowRow(supabase, a));
export const useSetRunOfShowRowKind = (showDateId: string) =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowKind>) => setRunOfShowRowKind(supabase, a), {
    explainForbidden: (a) => ({ showDateId, rowId: a.rowId }),
  });
export const useSetRunOfShowCell = (showDateId: string) =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowCell>) => setRunOfShowCell(supabase, a), {
    explainForbidden: (a) => ({ showDateId, rowId: a.rowId }),
  });
export const useDeleteRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof deleteRunOfShowRow>) => deleteRunOfShowRow(supabase, a));
export const useReorderRunOfShowRows = () =>
  useRunOfShowMutation((a: Args<typeof reorderRunOfShowRows>) => reorderRunOfShowRows(supabase, a));
export const useUpdateRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowColumn>) => updateRunOfShowColumn(supabase, a));
export const useUpdateRunOfShowBuiltinColumn = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowBuiltinColumn>) => updateRunOfShowBuiltinColumn(supabase, a));
export const useAddRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof addRunOfShowColumn>) => addRunOfShowColumn(supabase, a));
export const useMoveRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof moveRunOfShowColumn>) => moveRunOfShowColumn(supabase, a));
export const useRemoveRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof removeRunOfShowColumn>) => removeRunOfShowColumn(supabase, a));
export const useSetRowArtists = () =>
  useRunOfShowMutation((a: Args<typeof setRowArtists>) => setRowArtists(supabase, a));
export const useSetRunOfShowRowDuration = (showDateId: string) =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowDuration>) => setRunOfShowRowDuration(supabase, a), {
    explainForbidden: (a) => ({ showDateId, rowId: a.rowId }),
  });
export const useSetRunOfShowRowTimed = (showDateId: string) =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowTimed>) => setRunOfShowRowTimed(supabase, a), {
    explainForbidden: (a) => ({ showDateId, rowId: a.rowId }),
  });
export const useClearRunOfShow = () =>
  useRunOfShowMutation((a: Args<typeof clearRunOfShow>) => clearRunOfShow(supabase, a));

/** Dates the editor can copy from, with one suggestion marked. Empty for non-editors. */
export function useRunOfShowCopySources(showDateId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "copy-sources", showDateId],
    enabled: !!showDateId,
    queryFn: () => fetchRunOfShowCopySources(supabase, { showDateId: showDateId! }),
  });
}

/** The source date behind a copied sheet (provenance line). */
export function useRunOfShowSheetDate(sheetId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "sheet-date", sheetId],
    enabled: !!sheetId,
    queryFn: () => fetchRunOfShowSheetDate(supabase, { sheetId: sheetId! }),
  });
}

/**
 * copyNotEmpty is not toasted: the caller answers it with a replace confirm. The sheet changed
 * under the caller, so the whole prefix is refreshed to drop the stale empty view.
 */
export const useCopyRunOfShow = () =>
  useRunOfShowMutation((a: Args<typeof copyRunOfShow>) => copyRunOfShow(supabase, a), {
    skipToastFor: ["errors.copyNotEmpty"],
    invalidateOnError: ["errors.copyNotEmpty"],
  });

/** Active share links of a sheet (editors only; RLS returns nothing for anyone else). */
export function useRunOfShowShareLinks(sheetId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "share-links", sheetId],
    enabled: !!sheetId,
    queryFn: () => fetchRunOfShowShareLinks(supabase, { sheetId: sheetId! }),
  });
}

// gcTime 0: the answer carries the raw token, which is shown once and must not stay cached.
export const useCreateRunOfShowShareLink = () =>
  useRunOfShowMutation((a: Args<typeof createRunOfShowShareLink>) => createRunOfShowShareLink(supabase, a), {
    gcTime: 0,
  });
/** Changes a live link's columns (or name). Open pages pick it up within PUBLIC_REVOKE_LAG_SECONDS. */
export const useUpdateRunOfShowShareLink = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowShareLink>) => updateRunOfShowShareLink(supabase, a), {
    // The link was revoked or expired meanwhile: refresh the list so its row drops out.
    invalidateOnError: ["errors.shareLinkInactive"],
  });
export const useRevokeRunOfShowShareLink = () =>
  useRunOfShowMutation((a: Args<typeof revokeRunOfShowShareLink>) => revokeRunOfShowShareLink(supabase, a));

export const PUBLIC_SNAPSHOT_POLL_MS = IDLE_POLL_SECONDS * 1000;

/**
 * A refresh was rate limited while a good snapshot is cached. Thrown so the query keeps that
 * snapshot as its data, flags the error (reconnecting) and waits Retry-After before polling again.
 */
export class PublicSnapshotRateLimited extends Error {
  constructor(readonly retryAfterSeconds: number | undefined) {
    super("rate_limited");
    this.name = "PublicSnapshotRateLimited";
  }
}

/**
 * The public page's polling cadence: 5 s while the sheet is live or paused, 30 s otherwise;
 * Retry-After (or 30 s) after a rate limit; stopped once the link is refused for good, or when a
 * first load failed with no data (the page shows its retry button instead).
 */
export function publicSnapshotIntervalMs(state: {
  data: RunOfShowPublicResult | undefined;
  status: string;
  error?: unknown;
}): number | false {
  if (state.error instanceof PublicSnapshotRateLimited) {
    return (state.error.retryAfterSeconds ?? PUBLIC_SNAPSHOT_POLL_MS / 1000) * 1000;
  }
  const data = state.data;
  if (!data) return state.status === "error" ? false : PUBLIC_SNAPSHOT_POLL_MS;
  if (data.ok === true) return pollIntervalMs(data.snapshot.live ?? null);
  if (data.ok === false && data.reason === "rate_limited") return (data.retryAfterSeconds ?? PUBLIC_SNAPSHOT_POLL_MS / 1000) * 1000;
  return false;
}

/**
 * The cached public result plus the local request midpoint. The midpoint rides inside the cached
 * data so TanStack structural sharing carries it with the body it measured (Decision 7).
 */
interface PublicCache {
  result: RunOfShowPublicResult;
  midpointMs: number;
}

/**
 * The public page's snapshot (a sheet or a timer link). Polls on publicSnapshotIntervalMs; stops
 * once the link is not_found, revoked or expired. A rate limited or failed refresh keeps the last
 * good snapshot and sets `reconnecting`; the next good answer clears it. `offsetMs` is the server
 * clock offset, measured from the body's `live.serverNow` (see useServerOffset); 0 when the body
 * has none (a cached v3 body).
 */
export function useRunOfShowPublicSnapshot(
  token: string | null | undefined,
): UseQueryResult<RunOfShowPublicResult> & { reconnecting: boolean; offsetMs: number } {
  const qc = useQueryClient();
  const queryKey = ["run-of-show", "public", token];
  const query = useQuery<PublicCache>({
    queryKey,
    enabled: !!token,
    retry: (failureCount, error) => !(error instanceof PublicSnapshotRateLimited) && failureCount < 1,
    refetchOnWindowFocus: false,
    refetchInterval: (q) =>
      publicSnapshotIntervalMs({ data: q.state.data?.result, status: q.state.status, error: q.state.error }),
    queryFn: async () => {
      const t0 = Date.now();
      const result = await fetchRunOfShowPublicSnapshot(supabase, { token: token! });
      const t1 = Date.now();
      if (result.ok === false && result.reason === "rate_limited") {
        const previous = qc.getQueryData<PublicCache>(queryKey);
        if (previous?.result.ok) throw new PublicSnapshotRateLimited(result.retryAfterSeconds);
      }
      return { result, midpointMs: (t0 + t1) / 2 };
    },
  });
  const result = query.data?.result;
  // A v3 body carries no server clock (serverNow null): pass null, so the offset stays 0 rather
  // than being measured from some other timestamp.
  const serverNow = result?.ok ? result.snapshot.live.serverNow : null;
  const midpointMs = serverNow !== null ? query.data!.midpointMs : null;
  const offsetMs = useServerOffset(serverNow, midpointMs);
  const reconnecting = query.isError && result?.ok === true;
  // Not a spread: that would read every field and defeat TanStack's tracked props. Inherit from
  // the result instead, so only the fields a caller touches are tracked.
  return Object.defineProperties(Object.create(query) as typeof query, {
    data: { value: result, enumerable: true },
    reconnecting: { value: reconnecting, enumerable: true },
    offsetMs: { value: offsetMs, enumerable: true },
  }) as UseQueryResult<RunOfShowPublicResult> & { reconnecting: boolean; offsetMs: number };
}

/**
 * Row count and timed total per date for the date cards on Shows and Bookings. Under the
 * "run-of-show" prefix, so every run of show write refreshes it. Callers gate `enabled` on the
 * run_of_show entitlement and a staff role; RLS answers the rest per id.
 */
export function useRunOfShowSummaries(showDateIds: string[], options: { enabled: boolean }) {
  const ids = [...new Set(showDateIds)].sort();
  return useQuery({
    queryKey: ["run-of-show", "summaries", ids],
    enabled: options.enabled && ids.length > 0,
    queryFn: () => fetchRunOfShowSheetSummaries(supabase, ids),
    staleTime: 30_000,
  });
}

/** "Show while calling": pick one visible department column (or null to stop) for the live caller. */
export const useSetRunOfShowLiveNotesColumn = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowLiveNotesColumn>) => setRunOfShowLiveNotesColumn(supabase, a));

/**
 * History entries of a sheet, newest first. refreshKey (the sheet's updated_at) refetches the
 * list while someone keeps editing; a preview is keyed by version id and never moves.
 */
export function useRunOfShowVersions(sheetId: string | null, refreshKey: string | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "versions", sheetId, refreshKey],
    enabled: !!sheetId,
    placeholderData: keepPreviousData,
    queryFn: () => fetchRunOfShowVersions(supabase, { sheetId: sheetId! }),
  });
}

/**
 * One entry's state for the read only preview. A found state is fresh for five minutes (keyed by
 * the entry id only, so a sheet edit does not refetch it). A null answer (nothing to restore, or the entry was just pruned) is stale at once,
 * so reopening the entry asks again instead of keeping an empty preview.
 */
export function useRunOfShowVersionState(versionId: string | null) {
  return useQuery({
    queryKey: ["run-of-show", "version-state", versionId],
    enabled: !!versionId,
    staleTime: (query) => (query.state.data === null ? 0 : 5 * 60 * 1000),
    queryFn: () => fetchRunOfShowVersionState(supabase, { versionId: versionId! }),
  });
}

export const useSaveRunOfShowVersion = () =>
  useRunOfShowMutation((a: Args<typeof saveRunOfShowVersion>) => saveRunOfShowVersion(supabase, a));
export const useRestoreRunOfShowVersion = () =>
  useRunOfShowMutation((a: Args<typeof restoreRunOfShowVersion>) => restoreRunOfShowVersion(supabase, a));

// ── Templates and segments ───────────────────────────────────────────────────

/** The org's run of show templates (editors only). Pass the active org id. */
export function useRunOfShowTemplates(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "templates", orgId],
    enabled: !!orgId,
    queryFn: () => fetchRunOfShowTemplates(supabase, { orgId: orgId! }),
  });
}

/** Dates whose sheet was made from the template and still has rows ("Used on"). */
export function useRunOfShowTemplateDates(templateId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "template-dates", templateId],
    enabled: !!templateId,
    queryFn: () => fetchRunOfShowTemplateDates(supabase, { templateId: templateId! }),
  });
}

/** The org's run of show segments (editors only). Pass the active org id. */
export function useRunOfShowSegments(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["run-of-show", "segments", orgId],
    enabled: !!orgId,
    queryFn: () => fetchRunOfShowSegments(supabase, { orgId: orgId! }),
  });
}

/** A gone template or segment refreshes the library so its entry drops out. */
const LIBRARY_GONE: RunOfShowErrorKey[] = ["errors.templateNotFound", "errors.segmentNotFound"];

export const useSaveRunOfShowTemplate = () =>
  useRunOfShowMutation((a: Args<typeof saveRunOfShowTemplate>) => saveRunOfShowTemplate(supabase, a));
export const useUpdateRunOfShowTemplate = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowTemplate>) => updateRunOfShowTemplate(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
export const useSetRunOfShowTemplateDefault = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowTemplateDefault>) => setRunOfShowTemplateDefault(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
export const useDeleteRunOfShowTemplate = () =>
  useRunOfShowMutation((a: Args<typeof deleteRunOfShowTemplate>) => deleteRunOfShowTemplate(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
/**
 * Like useCopyRunOfShow: copyNotEmpty is not toasted (the caller answers it with a replace
 * confirm) and refreshes the prefix to drop the stale empty view.
 */
export const useCopyRunOfShowFromTemplate = () =>
  useRunOfShowMutation((a: Args<typeof copyRunOfShowFromTemplate>) => copyRunOfShowFromTemplate(supabase, a), {
    skipToastFor: ["errors.copyNotEmpty"],
    invalidateOnError: ["errors.copyNotEmpty", ...LIBRARY_GONE],
  });
export const useSaveRunOfShowSegment = () =>
  useRunOfShowMutation((a: Args<typeof saveRunOfShowSegment>) => saveRunOfShowSegment(supabase, a));
export const useRenameRunOfShowSegment = () =>
  useRunOfShowMutation((a: Args<typeof renameRunOfShowSegment>) => renameRunOfShowSegment(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
export const useDeleteRunOfShowSegment = () =>
  useRunOfShowMutation((a: Args<typeof deleteRunOfShowSegment>) => deleteRunOfShowSegment(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
export const useInsertRunOfShowSegment = () =>
  useRunOfShowMutation((a: Args<typeof insertRunOfShowSegment>) => insertRunOfShowSegment(supabase, a), {
    invalidateOnError: LIBRARY_GONE,
  });
