import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchRunOfShowFollowState } from "@/data/runOfShowFollow";
import { followState, pollIntervalMs, type RunOfShowLiveState } from "@/lib/runOfShow/live";
import { useRunOfShowLive } from "@/hooks/useRunOfShowLive";
import { useServerOffset } from "@/hooks/useServerOffset";

type FollowClient = Pick<typeof supabase, "rpc" | "from" | "channel" | "removeChannel">;

type FollowCache = { state: RunOfShowLiveState; serverNow: string; midpointMs: number };

const FOLLOW_CLOCK_MS = 60_000;

const followKey = (sheetId: string | null) => ["run-of-show", "follow", sheetId] as const;

/**
 * The live state a follow view reads (Decision 8). Staff (`staff: true`: admins and producers)
 * use B1's realtime state (useRunOfShowLive). Everyone else (booked artists) polls the narrowed
 * run_of_show_follow_state read: 5 s while live or paused, 30 s otherwise; it carries no caller,
 * run or step. `live` is passed through followState (an abandoned run reads as ended at its last
 * activity, an explicit end more than 12 hours old reads as idle). Nothing fetches while
 * `enabled` is false or there is no sheet. `updatedAt` is when the state was last read (the
 * follow footer's "Updated"), null before the first read.
 */
export function useRunOfShowFollow(
  a: { sheetId: string | null; staff: boolean; enabled: boolean },
  client: FollowClient = supabase,
): {
  live: RunOfShowLiveState | null;
  offsetMs: number;
  isError: boolean;
  reconnecting: boolean;
  updatedAt: Date | null;
} {
  const staffLive = useRunOfShowLive(a.sheetId, a.enabled && a.staff, client);
  const polling = a.enabled && !a.staff && !!a.sheetId;
  const db = client as typeof supabase;

  const query = useQuery({
    queryKey: followKey(a.sheetId),
    enabled: polling,
    refetchInterval: (q) => {
      const d = q.state.data;
      return pollIntervalMs(d ? followState(d.state, Date.parse(d.serverNow)) : null);
    },
    queryFn: async (): Promise<FollowCache> => {
      const t0 = Date.now();
      const r = await fetchRunOfShowFollowState(db, a.sheetId!);
      const t1 = Date.now();
      return { state: r.state, serverNow: r.serverNow, midpointMs: (t0 + t1) / 2 };
    },
  });
  const data = polling ? query.data : undefined;
  const pollOffset = useServerOffset(data?.serverNow ?? null, data?.midpointMs ?? null);

  const raw = a.staff ? staffLive.live : (data?.state ?? null);
  const offsetMs = a.staff ? staffLive.offsetMs : pollOffset;
  // The local clock, re-read once a minute, so an explicit end flips to idle after 12 hours on
  // an open page even when no new state arrives. The thresholds are hours, so a minute is plenty.
  const [localNow, setLocalNow] = useState(() => Date.now());
  useEffect(() => {
    if (!a.enabled || !a.sheetId) return;
    const id = setInterval(() => setLocalNow(Date.now()), FOLLOW_CLOCK_MS);
    return () => clearInterval(id);
  }, [a.enabled, a.sheetId]);
  const live = useMemo(() => (raw ? followState(raw, localNow + offsetMs) : null), [raw, offsetMs, localNow]);

  const isError = a.staff ? staffLive.isError : polling && query.isError;
  const reconnecting = isError && raw !== null;
  const readAt = a.staff ? (staffLive.dataUpdatedAt ?? 0) : polling ? query.dataUpdatedAt : 0;
  const updatedAt = useMemo(() => (raw && readAt > 0 ? new Date(readAt) : null), [raw, readAt]);
  return { live, offsetMs, isError, reconnecting, updatedAt };
}
