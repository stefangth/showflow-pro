import { hasResponseContext, readEdgeError } from "@/lib/edgeErrors";

/** Where the org the user came from is parked while they are inside a shared sample workspace. */
export const SAMPLE_RETURN_KEY = "showflow.sampleReturnOrg";

const SAMPLE_READ_ONLY = "sample_read_only";

export function isSampleOrg(org: { sample_kind?: string | null } | null): boolean {
  return !!org?.sample_kind;
}

/** The orgs a user actually owns: shared sample workspaces are visited, never lived in. */
export function realOrgs<T extends { sample_kind?: string | null }>(orgs: T[]): T[] {
  return orgs.filter((o) => !o.sample_kind);
}

/** True for a PostgREST error or edge-function body saying a write hit a read-only sample. */
export function isSampleReadOnlyError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const { message, error } = err as { message?: unknown; error?: unknown };
  if (typeof message === "string" && message.includes(SAMPLE_READ_ONLY)) return true;
  return typeof error === "string" && error === SAMPLE_READ_ONLY;
}

/** As isSampleReadOnlyError, and also reads the body of a supabase-js FunctionsHttpError
 *  (`{ error: "sample_read_only" }`), which can only be read asynchronously. */
export async function isSampleReadOnlyErrorAsync(err: unknown): Promise<boolean> {
  if (isSampleReadOnlyError(err)) return true;
  if (!hasResponseContext(err)) return false;
  return (await readEdgeError(err)) === SAMPLE_READ_ONLY;
}
