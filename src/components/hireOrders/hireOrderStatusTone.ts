import type { Tone } from "@/components/ui/tones";

/**
 * Status to TONES tone for a hire order, for surfaces that render a StatusPill instead
 * of HireOrderStatusBadge (the public sandbox page). The Badge variants below map to the same
 * tones (secondary/neutral = neutral, hold = waiting, confirmed = confirmed), but they
 * are variants rather than tones, so the two cannot literally share one lookup.
 */
export const HIRE_ORDER_STATUS_TONE: Record<string, Tone> = {
  draft: "neutral",
  ready: "accent",
  issued: "waiting",
  countersigned: "confirmed",
  void: "neutral",
};
