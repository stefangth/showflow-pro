// Edge-side date and time format lookups on top of the pure helpers in ./formats.ts.
//
// One rule (docs/superpowers/specs/2026-12-18-date-time-formats.md): an email to one
// person uses that person's format (their profile choices, else the workspace's);
// contracts and other shared documents use the workspace format. A workspace that
// never picked is day first, 24 hour, so nothing changes for it.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { resolveOrgSetting } from "./settings.ts";
import { resolveOrgLocale, type ServerLocale } from "./orgLocale.ts";
import {
  DEFAULT_FORMAT, ORG_DATE_FORMAT_SETTING_KEY, coerceFormat, formatClock, intlLocale, numericDateKey, resolveFormat,
  type DisplayFormat,
} from "./formats.ts";
import { safeZone } from "./timeZones.ts";

/** The workspace format. A failed read is logged and reads as the default. */
export async function orgDateFormat(admin: SupabaseClient, orgId: string | null | undefined): Promise<DisplayFormat> {
  if (!orgId) return DEFAULT_FORMAT;
  try {
    return coerceFormat(await resolveOrgSetting<unknown>(admin, orgId, ORG_DATE_FORMAT_SETTING_KEY, null));
  } catch (e) {
    console.error("dateFormats: org format read failed, using the default", { org: orgId, error: (e as Error).message });
    return DEFAULT_FORMAT;
  }
}

/**
 * Each user's format in one batched profiles read: their own choices, else `workspace`.
 * A failed read is logged and everyone gets `workspace`.
 */
export async function recipientFormats(
  admin: SupabaseClient,
  userIds: string[],
  workspace: DisplayFormat,
): Promise<Map<string, DisplayFormat>> {
  const out = new Map<string, DisplayFormat>(userIds.map((id) => [id, workspace]));
  if (userIds.length === 0) return out;
  try {
    const { data, error } = await admin.from("profiles").select("user_id, date_order, clock").in("user_id", userIds);
    if (error) throw error;
    for (const p of (data ?? []) as Array<{ user_id: string; date_order: string | null; clock: string | null }>) {
      out.set(p.user_id, resolveFormat(workspace, p));
    }
  } catch (e) {
    console.error("dateFormats: profile format read failed, using the workspace format", { error: (e as Error).message });
  }
  return out;
}

/**
 * Everything an email sender needs to write dates for its recipients in one call: the
 * workspace language (as `resolveOrgLocale` decides it) and each user's format. Never
 * throws: any failed read falls back to English and the workspace (else default) format.
 */
export async function emailDateWriter(
  admin: SupabaseClient,
  orgId: string | null | undefined,
  userIds: string[],
): Promise<{ locale: ServerLocale; formatFor: (userId: string | null | undefined) => DisplayFormat; date: (dateOnly: string | null | undefined, userId: string | null | undefined) => string }> {
  const locale: ServerLocale = orgId ? await resolveOrgLocale(admin, orgId).catch(() => "en" as const) : "en";
  const workspace = await orgDateFormat(admin, orgId);
  const byUser = await recipientFormats(admin, [...new Set(userIds)], workspace);
  const formatFor = (userId: string | null | undefined) => (userId ? byUser.get(userId) : undefined) ?? workspace;
  return {
    locale,
    formatFor,
    date: (dateOnly, userId) => (dateOnly ? formatDateLabel(dateOnly, locale, formatFor(userId)) : ""),
  };
}

/**
 * A `YYYY-MM-DD` date with its weekday for an email or document, e.g.
 * `Wed, 30 Dec 2026` (day first), `Wed, Dec 30, 2026` (month first),
 * `Mi., 30. Dez. 2026` (German). Built at UTC midnight and formatted in UTC so no
 * server zone can shift the day. Non-date input comes back unchanged.
 */
export function formatDateLabel(dateOnly: string, locale: string, f: DisplayFormat = DEFAULT_FORMAT): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateOnly)) return dateOnly;
  const d = new Date(`${dateOnly.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateOnly;
  return d.toLocaleDateString(intlLocale(locale, f), {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  });
}

/** A `YYYY-MM-DD` date as numbers in the format's order, e.g. `30/12/2026`. */
export function formatDateNumeric(dateOnly: string, locale: string, f: DisplayFormat = DEFAULT_FORMAT): string {
  return numericDateKey(dateOnly, locale, f);
}

/** An instant as a numeric date and clock time in `zone`, e.g. `15/01/2026, 19:00`,
 *  `01/15/2026, 7:00 PM` or `15.01.2026, 19:00` (German). */
export function formatDateTimeIn(at: Date, zone: string, locale: string, f: DisplayFormat = DEFAULT_FORMAT): string {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-US", {
    timeZone: safeZone(zone), year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(at)) parts[p.type] = p.value;
  const date = numericDateKey(`${parts.year}-${parts.month}-${parts.day}`, locale, f);
  return `${date}, ${formatClock(`${parts.hour}:${parts.minute}`, f)}`;
}

/** A long written date for an expiry line, e.g. `30 December 2026` or `December 30, 2026`,
 *  on the UTC calendar day. */
export function formatLongDate(at: Date, locale: string, f: DisplayFormat = DEFAULT_FORMAT): string {
  return new Intl.DateTimeFormat(intlLocale(locale, f), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(at);
}
