import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/** The error code every refusal of a write to a sample org carries (edge 403 body and the DB guard message). */
export const SAMPLE_READ_ONLY = "sample_read_only";

export type SampleKind = "production" | "staffing" | "sport";
export type SampleLang = "en" | "de";

/** The six shared sample workspaces: one per workspace type and language. */
export const SAMPLE_PAIRS: ReadonlyArray<{ kind: SampleKind; lang: SampleLang }> = [
  { kind: "production", lang: "en" },
  { kind: "production", lang: "de" },
  { kind: "staffing", lang: "en" },
  { kind: "staffing", lang: "de" },
  { kind: "sport", lang: "en" },
  { kind: "sport", lang: "de" },
];

/**
 * True when the org is a shared read-only sample (organizations.sample_kind is set).
 * Throws on a lookup error so callers fail closed rather than treating "unknown" as "real".
 * An unknown org is not a sample.
 */
export async function isSampleOrg(admin: SupabaseClient, orgId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("organizations").select("sample_kind").eq("id", orgId).maybeSingle();
  if (error) throw error;
  const row = data as { sample_kind?: string | null } | null;
  return !!row && row.sample_kind != null;
}

/**
 * True when an auth refusal is the sample read-only 403. Endpoints that try a second role
 * after an admin check use this to return it as is: a sample visitor holds an admin seat
 * only, so falling through to the producer check would turn the calm refusal into "Forbidden".
 */
export async function isSampleRefusal(res: Response): Promise<boolean> {
  if (res.status !== 403) return false;
  try {
    const body = await res.clone().json() as { error?: unknown };
    return body?.error === SAMPLE_READ_ONLY;
  } catch {
    return false;
  }
}
