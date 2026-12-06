import type { Deps } from "./deps.ts";

/**
 * True once the org has asked anyone: at least one `bookings` row or one
 * `booking_audit_log` row. Same signal as `anyAskSent` in src/data/quickStart.ts.
 *
 * The importers use it to hold the automatic first round of offers until the owner
 * has made a first ask on purpose. `onError` decides what a read error means:
 *  - "open" (default, airtable-poll cron): returns true, today's behaviour, so a flaky
 *    read never silently stops a running org's auto-open for that tick's new dates.
 *  - "closed" (one-shot sheet import): returns false. Offers sent by mistake on a first
 *    import cannot be taken back; a skipped auto-open can be opened by hand.
 */
export async function hasAskedAnyone(
  admin: Deps["admin"],
  orgId: string,
  opts: { onError?: "open" | "closed" } = {},
): Promise<boolean> {
  const onErrorResult = (opts.onError ?? "open") === "open";
  const bookings = await admin.from("bookings").select("id").eq("org_id", orgId).limit(1);
  if (bookings.error) return onErrorResult;
  if ((bookings.data ?? []).length > 0) return true;
  const audit = await admin.from("booking_audit_log").select("id").eq("org_id", orgId).limit(1);
  if (audit.error) return onErrorResult;
  return (audit.data ?? []).length > 0;
}
