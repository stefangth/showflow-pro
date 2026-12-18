// Edge-side zone lookups on top of the pure helpers in ./timeZones.ts.
//
// One rule (docs/superpowers/plans/2026-12-17-time-zones.md): venue things use the
// date's zone (city zone, else workspace zone); org-wide things use the workspace
// zone; personal moments in an email use the recipient's zone (profile zone, else
// detected device zone, else workspace zone, the order of SQL user_time_zone()).
// An org that never set a zone is Europe/Berlin, so nothing changes for it.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { DEFAULT_TIME_ZONE, safeZone } from "./timeZones.ts";
import { DEFAULT_FORMAT, type DisplayFormat } from "./formats.ts";
import { formatDateTimeIn } from "./dateFormats.ts";

/** The workspace zone of an org row (as getActiveOrgs reads it); Berlin when unset or unknown. */
export function orgZoneOf(org: { id?: string; time_zone?: string | null }): string {
  return safeZone(org.time_zone);
}

/**
 * Each user's zone for personal moments, mirroring SQL user_time_zone() in one
 * batched profiles read: profile zone, else detected zone, else `orgZone`.
 * A failed read is logged and everyone gets `orgZone`.
 */
export async function recipientZones(
  admin: SupabaseClient,
  userIds: string[],
  orgZone: string,
): Promise<Map<string, string>> {
  const fallback = safeZone(orgZone);
  const out = new Map<string, string>(userIds.map((id) => [id, fallback]));
  if (userIds.length === 0) return out;
  const { data, error } = await admin
    .from("profiles").select("user_id, time_zone, detected_time_zone").in("user_id", userIds);
  if (error) {
    console.error("zones: profile zone read failed, using the workspace zone", { error: (error as Error).message });
    return out;
  }
  for (const p of (data ?? []) as Array<{ user_id: string; time_zone: string | null; detected_time_zone: string | null }>) {
    out.set(p.user_id, safeZone(p.time_zone, safeZone(p.detected_time_zone, fallback)));
  }
  return out;
}

/** The zone of a show date's venue (SQL show_date_time_zone). Berlin when it answers nothing; throws on error. */
export async function showDateTimeZone(admin: SupabaseClient, showDateId: string): Promise<string> {
  const { data, error } = await admin.rpc("show_date_time_zone", { p_show_date: showDateId });
  if (error) throw new Error((error as { message?: string }).message ?? "show_date_time_zone failed");
  return safeZone(typeof data === "string" ? data : null, DEFAULT_TIME_ZONE);
}

/** A deadline ("answer by") in `zone`, written in the recipient's format: "15/01/2026, 19:00"
 *  (default), "01/15/2026, 7:00 PM" (US) or "15.01.2026, 19:00" (German). */
export function formatDeadline(at: Date, zone: string, locale: string, format: DisplayFormat = DEFAULT_FORMAT): string {
  return formatDateTimeIn(at, zone, locale, format);
}
