import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";
import { runOfShowErrorKey } from "@/lib/runOfShow/errors";
import { normaliseAbandoned, type LiveLogEntry, type RunOfShowLiveState } from "@/lib/runOfShow/live";
import {
  endRunOfShowLive,
  fetchRunOfShowLiveLog,
  fetchRunOfShowLiveState,
  pauseRunOfShowLive,
  resumeRunOfShowLive,
  startRunOfShowLive,
  stepRunOfShowLive,
  takeOverRunOfShowLive,
  type LiveRpcResult,
} from "@/data/runOfShowLive";

export type LiveAction =
  | { kind: "start"; session: 1 | 2 | 3 | null; keepTimes: boolean }
  | { kind: "step"; dir: "next" | "back" }
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "end" }
  | { kind: "takeOver" };

/** The cached live state and the server clock offset measured by the call that returned it. */
type LiveCache = { state: RunOfShowLiveState; offsetMs: number };

/** A busy refusal (a reorder or delete holds the target row) is retried once after this long. */
export const LIVE_BUSY_RETRY_MS = 300;

const liveKey = (sheetId: string | null) => ["run-of-show", "live", sheetId] as const;
const liveLogPrefix = (sheetId: string | null) => ["run-of-show", "live-log", sheetId] as const;

type LiveClient = Pick<typeof supabase, "rpc" | "from" | "channel" | "removeChannel">;

/**
 * True when `a` is a later state of the same sheet's live row than `b`. step_seq only ever grows
 * (start and every step, pause, resume, end and take over bump it, and a new run continues the
 * count), so a higher stepSeq is newer. Only deleting the live row can restart the count at 0, so
 * a higher stepSeq also has to be no older by updatedAt; when either timestamp is missing the
 * stepSeq alone decides.
 */
function isNewerThan(a: RunOfShowLiveState, b: RunOfShowLiveState): boolean {
  if (a.stepSeq <= b.stepSeq) return false;
  if (a.updatedAt && b.updatedAt) return Date.parse(a.updatedAt) >= Date.parse(b.updatedAt);
  return true;
}

/**
 * Runs the call and measures the server clock offset against the request midpoint. The state
 * is read as of the server's clock, so an abandoned run comes back as ended.
 */
async function measured(call: () => Promise<LiveRpcResult>): Promise<{ result: LiveRpcResult; offsetMs: number }> {
  const t0 = Date.now();
  const raw = await call();
  const t1 = Date.now();
  const result = { ...raw, state: normaliseAbandoned(raw.state, Date.parse(raw.serverNow)) };
  return { result, offsetMs: Date.parse(raw.serverNow) - (t0 + t1) / 2 };
}

/**
 * The live state of a sheet, its log, and the calls that change it. Every countdown is
 * computed locally from `live` and the server clock (`offsetMs`, see useServerNow).
 *
 * Follows run_of_show_live over Realtime: INSERT and UPDATE filtered to this sheet, never
 * DELETE (Realtime does not apply RLS to deletes). The payload does not carry the caller's
 * name, so each event refetches the state RPC (and the log). Calls write the state they get
 * back into the cache and never invalidate the sheet. A refusal (`ok: false`) is returned,
 * not toasted; only a hard error toasts, and `act` then resolves null.
 *
 * An abandoned run (no activity for 12 hours, Decision 11) reads as ended, judged by the server
 * clock of the call that returned it.
 */
export function useRunOfShowLive(
  sheetId: string | null,
  enabled: boolean,
  client: LiveClient = supabase,
): {
  live: RunOfShowLiveState | null;
  offsetMs: number;
  isLoading: boolean;
  /** The state read failed: the page shows nothing live and keeps the plan strip. */
  isError: boolean;
  log: LiveLogEntry[];
  act: (a: LiveAction) => Promise<LiveRpcResult | null>;
  pending: boolean;
  /** When the state was last read (ms, local clock), 0 before the first read. */
  dataUpdatedAt?: number;
} {
  const qc = useQueryClient();
  const db = client as typeof supabase;
  const on = enabled && !!sheetId;

  const stateQuery = useQuery({
    queryKey: liveKey(sheetId),
    enabled: on,
    queryFn: async (): Promise<LiveCache> => {
      const { result, offsetMs } = await measured(() => fetchRunOfShowLiveState(db, sheetId!));
      // A refetch that started before a call's answer can land after it. Keep the cached state
      // when it is newer than what was just read, so the next press does not go out stale.
      const cached = qc.getQueryData<LiveCache>(liveKey(sheetId));
      if (cached && isNewerThan(cached.state, result.state)) return cached;
      return { state: result.state, offsetMs };
    },
  });

  const runId = stateQuery.data?.state.runId ?? null;
  const logQuery = useQuery({
    queryKey: [...liveLogPrefix(sheetId), runId],
    enabled: on && !!runId,
    queryFn: () => fetchRunOfShowLiveLog(db, { sheetId: sheetId!, runId: runId! }),
  });

  useEffect(() => {
    if (!on) return;
    const refetch = () => {
      void qc.invalidateQueries({ queryKey: liveKey(sheetId) });
      void qc.invalidateQueries({ queryKey: liveLogPrefix(sheetId) });
    };
    const filter = `sheet_id=eq.${sheetId}`;
    const channel = client
      .channel(`rt-run-of-show-live-${sheetId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "run_of_show_live", filter }, refetch)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "run_of_show_live", filter }, refetch)
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [on, sheetId, client, qc]);

  const mutation = useMutation({
    mutationFn: async (a: LiveAction): Promise<LiveRpcResult> => {
      const id = sheetId!;
      const currentSeq = () => qc.getQueryData<LiveCache>(liveKey(id))?.state.stepSeq ?? 0;
      const send = (seq: number): Promise<LiveRpcResult> => {
        switch (a.kind) {
          case "start":
            return startRunOfShowLive(db, { sheetId: id, session: a.session, keepTimes: a.keepTimes });
          case "step":
            return stepRunOfShowLive(db, { sheetId: id, expectedSeq: seq, dir: a.dir });
          case "pause":
            return pauseRunOfShowLive(db, { sheetId: id, expectedSeq: seq });
          case "resume":
            return resumeRunOfShowLive(db, { sheetId: id, expectedSeq: seq });
          case "end":
            return endRunOfShowLive(db, { sheetId: id, expectedSeq: seq });
          case "takeOver":
            return takeOverRunOfShowLive(db, { sheetId: id, expectedSeq: seq });
        }
      };
      const sendAndStore = async (seq: number) => {
        const { result, offsetMs } = await measured(() => send(seq));
        qc.setQueryData<LiveCache>(liveKey(id), { state: result.state, offsetMs });
        if (result.ok) void qc.invalidateQueries({ queryKey: liveLogPrefix(id) });
        return result;
      };

      const seq = currentSeq();
      const first = await sendAndStore(seq);
      if (first.ok || first.reason !== "busy") return first;
      await new Promise((resolve) => setTimeout(resolve, LIVE_BUSY_RETRY_MS));
      // A step retried after someone else stepped would step twice: retry it only on the same seq.
      if (a.kind === "step" && currentSeq() !== seq) return first;
      return sendAndStore(currentSeq());
    },
    onError: (e: unknown) => {
      toast.error(i18n.t(`runOfShow:${runOfShowErrorKey(e)}`));
    },
  });

  const { mutateAsync } = mutation;
  const act = useCallback(
    async (a: LiveAction): Promise<LiveRpcResult | null> => {
      if (!sheetId) return null;
      try {
        return await mutateAsync(a);
      } catch {
        // Already toasted in onError.
        return null;
      }
    },
    [sheetId, mutateAsync],
  );

  const data = on ? stateQuery.data : undefined;
  return {
    live: data?.state ?? null,
    offsetMs: data?.offsetMs ?? 0,
    isLoading: on && stateQuery.isLoading,
    isError: on && stateQuery.isError,
    log: (on ? logQuery.data : undefined) ?? [],
    act,
    pending: mutation.isPending,
    dataUpdatedAt: on ? stateQuery.dataUpdatedAt : 0,
  };
}

/** The server's clock (local clock plus offsetMs), re-read every intervalMs. */
export function useServerNow(offsetMs: number, intervalMs = 250): number {
  const [localNow, setLocalNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setLocalNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return localNow + offsetMs;
}
