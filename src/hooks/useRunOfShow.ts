import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";
import { runOfShowErrorKey } from "@/lib/runOfShow/errors";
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

/** Other dates' sheets of the same show that can be copied from. */
export function useRunOfShowCopySources(showId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["run-of-show", "copy-sources", showId],
    enabled: enabled && !!showId,
    queryFn: () => fetchRunOfShowCopySources(supabase, { showId: showId! }),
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
export function useRunOfShowMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["run-of-show"] }),
    onError: (e: unknown) => toast.error(i18n.t(`runOfShow:${runOfShowErrorKey(e)}`)),
  });
}

type Args<T extends (c: typeof supabase, a: never) => unknown> = Parameters<T>[1];

export const useEnsureRunOfShowSheet = () =>
  useRunOfShowMutation((a: Args<typeof ensureRunOfShowSheet>) => ensureRunOfShowSheet(supabase, a));
export const useInsertRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof insertRunOfShowRow>) => insertRunOfShowRow(supabase, a));
export const useUpdateRunOfShowRow = () =>
  useRunOfShowMutation((a: Args<typeof updateRunOfShowRow>) => updateRunOfShowRow(supabase, a));
export const useSetRunOfShowRowKind = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowKind>) => setRunOfShowRowKind(supabase, a));
export const useSetRunOfShowCell = () =>
  useRunOfShowMutation((a: Args<typeof setRunOfShowCell>) => setRunOfShowCell(supabase, a));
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
  useRunOfShowMutation((a: Args<typeof setRunOfShowRowDuration>) => setRunOfShowRowDuration(supabase, a));
export const useClearRunOfShow = () =>
  useRunOfShowMutation((a: Args<typeof clearRunOfShow>) => clearRunOfShow(supabase, a));
export const useCopyRunOfShow = () =>
  useRunOfShowMutation((a: Args<typeof copyRunOfShow>) => copyRunOfShow(supabase, a));
