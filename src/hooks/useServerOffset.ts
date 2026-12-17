import { useState } from "react";

/**
 * The server clock offset (server minus local) from a body's `serverNow` and the local midpoint
 * of the request that fetched it. Recomputed only when `serverNow` changes (Decision 7): a
 * browser revalidation (304) hands back the cached body with its old `serverNow` and a new
 * midpoint, which would otherwise skew every countdown. 0 until the first answer; the last
 * offset stays when the inputs go null.
 */
export function useServerOffset(serverNow: string | null, requestMidpointMs: number | null): number {
  const [measured, setMeasured] = useState<{ serverNow: string; offsetMs: number } | null>(null);
  if (serverNow !== null && requestMidpointMs !== null && measured?.serverNow !== serverNow) {
    const parsed = Date.parse(serverNow);
    if (Number.isFinite(parsed)) {
      const next = { serverNow, offsetMs: parsed - requestMidpointMs };
      setMeasured(next);
      return next.offsetMs;
    }
  }
  return measured?.offsetMs ?? 0;
}
