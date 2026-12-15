import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";
import { runOfShowErrorKey, type RunOfShowErrorKey } from "@/lib/runOfShow/errors";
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
  addRunOfShowColumn,
  moveRunOfShowColumn,
  removeRunOfShowColumn,
  setRowArtists,
  setRunOfShowRowDuration,
  clearRunOfShow,
  fetchRunOfShowCopySources,
  fetchRunOfShowSheetDate,
  copyRunOfShow,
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

/** Every mutation busts the whole `['run-of-show']` prefix, never a sub-key. */
export function useRunOfShowMutation<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
  options: { skipToastFor?: RunOfShowErrorKey[]; invalidateOnError?: RunOfShowErrorKey[] } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["run-of-show"] }),
    onError: (e: unknown) => {
      const key = runOfShowErrorKey(e);
      if (options.invalidateOnError?.includes(key)) void qc.invalidateQueries({ queryKey: ["run-of-show"] });
      if (options.skipToastFor?.includes(key)) return;
      toast.error(i18n.t(`runOfShow:${key}`));
    },
  });
}

/**
 * The cell, duration and kind RPCs raise run_of_show_forbidden for a row that no longer exists
 * as well as for a missing right. The hook only knows the row id, so the grid tells the two
 * apart (it knows the date) and toasts itself.
 */
const FORBIDDEN_HANDLED_BY_CALLER = { skipToastFor: ["errors.forbidden" as const] };

type Args<T extends (c: typeof supabase, a: never) => unknown> = Parameters<T>[1];

export const useEnsureRunOfShowSheet = () =>
  useRunOfShowMutation((a: Args<typeof ensureRunOfShowSheet>) => ensureRunOfShowSheet(supabase, a));
export const useInsertRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof insertRunOfShowRow>) => insertRunOfShowRow(supabase, a));
export const useUpdateRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowRow>) => updateRunOfShowRow(supabase, a));
export const useSetRunOfShowRowKind = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowKind>) => setRunOfShowRowKind(supabase, a), FORBIDDEN_HANDLED_BY_CALLER);
export const useSetRunOfShowCell = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowCell>) => setRunOfShowCell(supabase, a), FORBIDDEN_HANDLED_BY_CALLER);
export const useDeleteRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof deleteRunOfShowRow>) => deleteRunOfShowRow(supabase, a));
export const useReorderRunOfShowRows = () =>
  useRunOfShowMutation((a: Args<typeof reorderRunOfShowRows>) => reorderRunOfShowRows(supabase, a));
export const useUpdateRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowColumn>) => updateRunOfShowColumn(supabase, a));
export const useAddRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof addRunOfShowColumn>) => addRunOfShowColumn(supabase, a));
export const useMoveRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof moveRunOfShowColumn>) => moveRunOfShowColumn(supabase, a));
export const useRemoveRunOfShowColumn = () =>
  useRunOfShowMutation((a: Args<typeof removeRunOfShowColumn>) => removeRunOfShowColumn(supabase, a));
export const useSetRowArtists = () =>
  useRunOfShowMutation((a: Args<typeof setRowArtists>) => setRowArtists(supabase, a));
export const useSetRunOfShowRowDuration = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowDuration>) => setRunOfShowRowDuration(supabase, a), FORBIDDEN_HANDLED_BY_CALLER);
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
