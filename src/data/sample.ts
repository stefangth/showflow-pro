import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { coerceOrgKind, type OrgKind } from "@/lib/orgKind";

export type SampleLang = "en" | "de";

export interface SampleInfo {
  kind: OrgKind;
  lang: SampleLang;
  artistUserId: string | null;
  artistName: string;
}

/** Join the shared sample workspace for the caller's language; returns the sample org id. */
export async function openSample(
  client: SupabaseClient<Database>,
  args: { fromOrgId: string; lang: SampleLang },
): Promise<string> {
  const { data, error } = await client.rpc("open_sample", { p_from_org: args.fromOrgId, p_lang: args.lang });
  if (error) throw error;
  return data as string;
}

export async function leaveSample(client: SupabaseClient<Database>): Promise<void> {
  const { error } = await client.rpc("leave_sample");
  if (error) throw error;
}

export async function fetchSampleInfo(
  client: SupabaseClient<Database>,
  args: { orgId: string },
): Promise<SampleInfo | null> {
  const { data, error } = await client.rpc("sample_info", { p_org: args.orgId });
  if (error) throw error;
  const row = (data ?? [])[0];
  if (!row) return null;
  return {
    kind: coerceOrgKind(row.kind),
    lang: row.lang === "de" ? "de" : "en",
    artistUserId: row.artist_user_id ?? null,
    artistName: row.artist_name,
  };
}

/** Whether a seeded sample exists for this workspace type and language (English counts as a fallback). */
export async function fetchSampleAvailable(
  client: SupabaseClient<Database>,
  args: { kind: OrgKind; lang: SampleLang },
): Promise<boolean> {
  const { data, error } = await client.rpc("sample_available", { p_kind: args.kind, p_lang: args.lang });
  if (error) throw error;
  return data === true;
}
