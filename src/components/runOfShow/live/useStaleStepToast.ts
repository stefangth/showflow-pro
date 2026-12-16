import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type { LiveRpcResult } from "@/data/runOfShowLive";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";

/**
 * Tells the caller that another user stepped a moment before their press. Returns a function
 * to call with the state before the press, the refused result and an undo (Task 11 wires it to
 * a Back step from the new state). It toasts only for a `stale` refusal whose new state has a
 * different caller than me and a different current row: a stale from my own second device, a
 * pause or a resume shows nothing, and `not_caller` is handled elsewhere.
 *
 * `titleFor` resolves a row id to its title (the toast names the new current row); a row it
 * cannot resolve shows no toast.
 */
export function useStaleStepToast(
  meUserId: string | null,
  titleFor: (rowId: string) => string | null,
): (before: RunOfShowLiveState, result: LiveRpcResult, undo: () => void) => void {
  const { t } = useTranslation("runOfShow");
  return useCallback(
    (before, result, undo) => {
      if (result.reason !== "stale") return;
      const next = result.state;
      if (next.callerUserId === meUserId) return;
      if (next.currentRowId === null || next.currentRowId === before.currentRowId) return;
      const title = titleFor(next.currentRowId);
      if (title === null) return;
      toast.info(
        t("live.stale.message", {
          name: next.callerName ?? t("live.stale.someone"),
          title,
        }),
        { action: { label: t("live.stale.undo"), onClick: undo } },
      );
    },
    [meUserId, titleFor, t],
  );
}
