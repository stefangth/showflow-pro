// The run-of-show-view throttle: the spec's five buckets over claim_public_link_slot.
//
//   bucket  limit/60 s  key (all HMAC'd with the throttleBucket subkey)    charged when
//   ip      1,500       ros-view:       HMAC(ip)                          every request, before any lookup
//   miss    30          ros-view-miss:  HMAC(ip)                          missing, malformed or unknown token,
//                                                                         and every "answered like revoked" link
//   link    120         ros-view-link:  HMAC(tokenHash|ip)                a valid link whose sheet is not live
//   live    1,200       ros-view-live:  HMAC(tokenHash|ip)                a valid link whose sheet is live
//   token   3,000       ros-view-token: HMAC(tokenHash)                   every valid link, across all IPs
//
// "Live" is run_of_show_live_running after normaliseAbandoned (B2 Decision 9): live or
// paused with activity in the last 12 hours. A request is charged in bucket order and
// stops at the first refusal, so a 429 from one bucket never charges a later one.
//
// The raw token never reaches this module: callers pass hashShareToken(token), and the
// hash itself only ever appears inside an HMAC message, never in a key or a log line.
// The throttle fails open (an RPC error, no data, no service role key): it protects
// availability and is not an access check.
import type { Deps } from "../_shared/deps.ts";
import { isRunning, normaliseAbandoned } from "../_shared/runOfShow/live.ts";
import { type LiveDbRow, liveStateFromRow } from "./liveRow.ts";
import { throttleKey } from "./snapshot.ts";

export type { LiveDbRow } from "./liveRow.ts";

export const LIMITS = { ip: 1500, miss: 30, link: 120, live: 1200, token: 3000 } as const;
export const THROTTLE_WINDOW_SECONDS = 60;
export type BucketName = keyof typeof LIMITS;

/** Who a request is charged to. `tokenHash` is the stored hash, required by link, live and token. */
export interface ThrottleSubject {
  ip: string;
  tokenHash?: string;
}

const PREFIX: Record<BucketName, string> = {
  ip: "ros-view",
  miss: "ros-view-miss",
  link: "ros-view-link",
  live: "ros-view-live",
  token: "ros-view-token",
};

/** The bucket key for one bucket. Bucket `ip` equals throttleBucket(ip), so today's counters carry over. */
export function bucketKey(name: BucketName, p: ThrottleSubject, serviceRoleKey: string): Promise<string> {
  if (name === "ip" || name === "miss") return throttleKey(PREFIX[name], p.ip, serviceRoleKey);
  if (!p.tokenHash) return Promise.reject(new Error(`throttle bucket ${name} needs a token hash`));
  const message = name === "token" ? p.tokenHash : `${p.tokenHash}|${p.ip}`;
  return throttleKey(PREFIX[name], message, serviceRoleKey);
}

/**
 * claim_public_link_slot is service-role-only and not in the generated types.
 * Narrow local cast; delete it at the next `supabase gen types` regeneration.
 */
type ClaimSlotRpc = {
  rpc: (
    fn: "claim_public_link_slot",
    args: { p_bucket: string; p_limit: number; p_window_seconds: number },
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Claims in order, stops at the first refusal; true when every claim passed or the throttle failed open. */
export async function claimAll(deps: Deps, claims: { name: BucketName; key: string }[]): Promise<boolean> {
  for (const { name, key } of claims) {
    try {
      const { data, error } = await (deps.admin as unknown as ClaimSlotRpc).rpc("claim_public_link_slot", {
        p_bucket: key,
        p_limit: LIMITS[name],
        p_window_seconds: THROTTLE_WINDOW_SECONDS,
      });
      if (error) {
        console.error("run-of-show-view: throttle failed open", { bucket: name, error: error.message });
        continue;
      }
      if (data === null || data === undefined) {
        console.error("run-of-show-view: throttle failed open, claim_public_link_slot returned no data", { bucket: name });
        continue;
      }
      if (data === false) return false;
    } catch (e) {
      console.error("run-of-show-view: throttle failed open", {
        bucket: name,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return true;
}

/**
 * Charges `names` in order for `subject` (keys from the service role key) and answers
 * whether the request may go on. With no service role key, or when a key cannot be
 * derived, the throttle is skipped (fails open, logged).
 */
export async function charge(deps: Deps, names: BucketName[], subject: ThrottleSubject): Promise<boolean> {
  const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceRoleKey) {
    console.error("run-of-show-view: throttle skipped, no service role key");
    return true;
  }
  let claims: { name: BucketName; key: string }[];
  try {
    claims = await Promise.all(names.map(async (name) => ({ name, key: await bucketKey(name, subject, serviceRoleKey) })));
  } catch (e) {
    // Fails open like a claim error: the throttle is not an access check. Never log the subject.
    console.error("run-of-show-view: throttle failed open, bucket key derivation failed", {
      buckets: names,
      error: e instanceof Error ? e.message : String(e),
    });
    return true;
  }
  return claimAll(deps, claims);
}

/** True when the sheet counts as live for the throttle: running after normaliseAbandoned. */
export function isLiveForThrottle(row: LiveDbRow | null, nowMs: number): boolean {
  return isRunning(normaliseAbandoned(liveStateFromRow(row, ""), nowMs));
}
