import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { RunOfShowLiveState } from "@/lib/runOfShow/live";

type PresenceClient = Pick<typeof supabase, "channel" | "removeChannel">;

const NOBODY: ReadonlySet<string> = new Set();

/**
 * Whether the current caller's client is on the sheet, over a Realtime Presence channel.
 * Advisory only (Decision 12): the server never reads it; it only decides when the UI shows
 * the "stopped answering" banner. The payload is `{ user_id }` and nothing else (Decision 8).
 *
 * Every editor's client joins while the run is live or paused; only the caller's own client
 * tracks itself. `absentSeconds` counts from the moment the caller left, or from mount when
 * the caller was never seen; it is 0 while the caller is online and null while not live.
 */
export function useLiveCallerPresence(
  sheetId: string | null,
  live: RunOfShowLiveState | null,
  meUserId: string | null,
  client: PresenceClient = supabase,
): { callerOnline: boolean; absentSeconds: number | null } {
  const active = !!sheetId && !!meUserId && !!live && (live.state === "live" || live.state === "paused");
  const callerId = active ? live.callerUserId : null;
  const isMe = active && callerId === meUserId;

  const [present, setPresent] = useState<ReadonlySet<string>>(NOBODY);
  // Ticks every second while live; a presence sync also stamps it, so a leave is timed exactly.
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  /** isMe as of the last commit: read by the subscribe callback and the tracking effect. */
  const isMeRef = useRef(isMe);

  // One channel per sheet for as long as the run is live; the caller changing does not rejoin.
  useEffect(() => {
    if (!active) return;
    const channel = client.channel(`run-of-show-live:${sheetId}`, {
      config: { presence: { key: meUserId! } },
    });
    channelRef.current = channel;
    channel
      .on("presence", { event: "sync" }, () => {
        setNow(Date.now());
        setPresent(new Set(Object.keys(channel.presenceState())));
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        subscribedRef.current = true;
        if (isMeRef.current) void channel.track({ user_id: meUserId! });
      });
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      channelRef.current = null;
      subscribedRef.current = false;
      void client.removeChannel(channel);
    };
  }, [active, sheetId, meUserId, client]);

  // Take over starts tracking; the call passing to someone else stops it.
  useEffect(() => {
    const channel = channelRef.current;
    if (channel && subscribedRef.current && isMeRef.current !== isMe) {
      if (isMe) void channel.track({ user_id: meUserId! });
      else void channel.untrack();
    }
    isMeRef.current = isMe;
  }, [isMe, meUserId]);

  const callerOnline = active && (isMe || (callerId !== null && present.has(callerId)));

  // When the caller went missing: adjusted during render whenever "who is missing" changes
  // (React's "adjust state when a prop changes" pattern), so it is the mount, the leave or the
  // take over, at the clock of that render.
  const missing = active && !callerOnline ? (callerId ?? "") : null;
  const [absence, setAbsence] = useState<{ missing: string | null; since: number }>(() => ({
    missing,
    since: now,
  }));
  if (absence.missing !== missing) setAbsence({ missing, since: now });

  if (!active) return { callerOnline: false, absentSeconds: null };
  if (missing === null) return { callerOnline, absentSeconds: 0 };
  const since = absence.missing === missing ? absence.since : now;
  return { callerOnline, absentSeconds: Math.max(0, Math.floor((now - since) / 1000)) };
}
