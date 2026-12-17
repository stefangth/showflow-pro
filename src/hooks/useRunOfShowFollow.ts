import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
 * `enabled` is false or there is no sheet. `updatedAt` is the follow footer's "Updated", null
 * before the first read: for artists, when the state was last read; for staff, the last event or read
 * (`tracking` tells the footer to show the clock instead while the channel is up and the run is live). `reconnecting` is
 * true once a read fails with a state on screen, and for staff also while a channel that had
 * subscribed is down (CHANNEL_ERROR, TIMED_OUT, CLOSED); when it comes back the state is reread,
 * since events sent while it was down are lost.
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
  /**
   * True when "Updated" should follow the clock: a staff viewer whose channel is subscribed
   * while the run is live or paused. The footer ticks itself (FOLLOW_LIVENESS_MS), so this hook
   * and its callers do not re-render every 5 s.
   */
  tracking: boolean;
} {
  const staffOn = a.enabled && a.staff && !!a.sheetId;
  // The follow view never shows B1's log, so staff skip reading it.
  const staffLive = useRunOfShowLive(a.sheetId, a.enabled && a.staff, client, { withLog: false });
  const rt = staffLive.realtime;
  const channelDown = staffOn && rt.everSubscribed && rt.status !== null && rt.status !== "SUBSCRIBED";
  const channelUp = staffOn && rt.status === "SUBSCRIBED";

  // Back from a drop: reread the state, the events sent meanwhile are gone.
  const qc = useQueryClient();
  const wasDown = useRef(false);
  useEffect(() => {
    if (channelDown) wasDown.current = true;
    else if (channelUp && wasDown.current) {
      wasDown.current = false;
      void qc.invalidateQueries({ queryKey: ["run-of-show", "live", a.sheetId] });
    }
  }, [channelDown, channelUp, qc, a.sheetId]);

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
  const reconnecting = raw !== null && (isError || channelDown);
  // The last event or read. A healthy live channel means the state is current as of now; the
  // footer shows the clock then (`tracking`), and this value when the channel is down.
  const heardAt = Math.max(rt.lastEventAt, staffLive.dataUpdatedAt ?? 0);
  const readAt = a.staff
    ? heardAt
    : polling
      ? query.dataUpdatedAt
      : 0;
  const updatedAt = useMemo(() => (raw && readAt > 0 ? new Date(readAt) : null), [raw, readAt]);
  const tracking = channelUp && !!live && (live.state === "live" || live.state === "paused");
  return { live, offsetMs, isError, reconnecting, updatedAt, tracking };
}
