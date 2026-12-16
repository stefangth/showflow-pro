import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { upsertOrgSetting } from "@/data/settings";
import {
  RUN_OF_SHOW_ARTIST_ACCESS_KEY,
  RUN_OF_SHOW_COLUMNS_KEY,
  RUN_OF_SHOW_DEFAULTS_KEY,
  RUN_OF_SHOW_SETTING_KEYS,
  RUN_OF_SHOW_SHARE_LINKS_KEY,
  normalizeDefaults,
  normalizeStartingColumns,
  normalizeSwitch,
  type RunOfShowSettingKey,
  type RunOfShowSettings,
} from "@/lib/runOfShow/settings";

/**
 * Run of show org settings (Settings > Modules > Run of show). Keys and parsers live in
 * src/lib/runOfShow/settings.ts; the guard, the share link revoke trigger and
 * revoke_run_of_show_share_links come from 20261216014500_run_of_show_settings.sql.
 */

interface SettingRow {
  org_id: string | null;
  key: string;
  value: unknown;
}

/**
 * All four settings in one read. Per key the org's own row wins, else the platform default
 * (org_id is null), else the code default, like get_org_setting. A JSON null value falls
 * through to the next tier.
 */
export async function fetchRunOfShowSettings(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<RunOfShowSettings> {
  const { data, error } = await client
    .from("app_settings")
    .select("org_id, key, value")
    .in("key", [...RUN_OF_SHOW_SETTING_KEYS])
    .or(`org_id.eq.${args.orgId},org_id.is.null`);
  if (error) throw error;
  const rows = (data ?? []) as unknown as SettingRow[];
  const pick = (key: RunOfShowSettingKey): unknown => {
    const forKey = rows.filter((r) => r.key === key && r.value != null);
    return (forKey.find((r) => r.org_id === args.orgId) ?? forKey.find((r) => r.org_id === null))?.value;
  };
  return {
    ...normalizeStartingColumns(pick(RUN_OF_SHOW_COLUMNS_KEY)),
    defaults: normalizeDefaults(pick(RUN_OF_SHOW_DEFAULTS_KEY)),
    shareLinks: normalizeSwitch(pick(RUN_OF_SHOW_SHARE_LINKS_KEY)),
    artistAccess: normalizeSwitch(pick(RUN_OF_SHOW_ARTIST_ACCESS_KEY)),
  };
}

/** Save one setting as the org's own row. RLS and the guard trigger decide who and what. */
export async function saveRunOfShowSetting(
  client: SupabaseClient<Database>,
  args: { orgId: string; key: RunOfShowSettingKey; value: Json },
): Promise<void> {
  await upsertOrgSetting(client, args.orgId, args.key, args.value);
}

/** Live (not revoked, not expired) share links of the org. Editors only (RLS), else 0. */
export async function countLiveRunOfShowShareLinks(
  client: SupabaseClient<Database>,
  args: { orgId: string; now?: Date },
): Promise<number> {
  const nowIso = (args.now ?? new Date()).toISOString();
  const { count, error } = await client
    .from("run_of_show_share_links")
    .select("id", { count: "exact", head: true })
    .eq("org_id", args.orgId)
    .is("revoked_at", null)
    .gt("expires_at", nowIso);
  if (error) throw error;
  return count ?? 0;
}

/**
 * revoke_run_of_show_share_links comes from 20261216014500_run_of_show_settings.sql, which is
 * not live until its PR merges, so the generated types do not list it. This cast covers exactly
 * that call; delete it (and call client.rpc directly) at the next type regeneration.
 */
interface PendingRevokeClient {
  rpc(
    fn: "revoke_run_of_show_share_links",
    args: { p_org: string },
  ): PromiseLike<{ data: unknown; error: Error | null }>;
}

/** Revokes every live share link of the org. Returns how many were revoked. */
export async function revokeAllRunOfShowShareLinks(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<number> {
  const { data, error } = await (client as unknown as PendingRevokeClient).rpc(
    "revoke_run_of_show_share_links",
    { p_org: args.orgId },
  );
  if (error) throw error;
  return typeof data === "number" ? data : 0;
}
