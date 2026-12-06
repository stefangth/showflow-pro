import type { Deps } from "./deps.ts";

/**
 * True once the org has asked anyone: at least one `bookings` row or one
 * `booking_audit_log` row. Same signal as `anyAskSent` in src/data/quickStart.ts.
 *
 * The importers use it to hold the automatic first round of offers until the owner
 * has made a first ask on purpose. A read error returns true (today's behaviour), so a
 * flaky read can never silently stop a running org's auto-open.
 */
export async function hasAskedAnyone(admin: Deps["admin"], orgId: string): Promise<boolean> {
  const bookings = await admin.from("bookings").select("id").eq("org_id", orgId).limit(1);
  if (bookings.error) return true;
  if ((bookings.data ?? []).length > 0) return true;
  const audit = await admin.from("booking_audit_log").select("id").eq("org_id", orgId).limit(1);
  if (audit.error) return true;
  return (audit.data ?? []).length > 0;
}
