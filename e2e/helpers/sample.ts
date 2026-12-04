/**
 * Sample workspace helper: runs the `sample-ops` reseed (the same call the nightly pg_cron
 * job makes) so the four shared samples exist and carry today's content. The cron secret is
 * read through the service-role-only `get_cron_secret()` RPC, as the edge functions do.
 */
import { adminClient } from "./supabase";

export async function reseedSamples(): Promise<void> {
  const admin = adminClient();
  const { data: secret, error } = await admin.rpc("get_cron_secret");
  if (error || typeof secret !== "string") {
    throw new Error(`reseedSamples: could not read the cron secret: ${error?.message ?? "empty"}`);
  }
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const res = await fetch(`${url}/functions/v1/sample-ops`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "X-Cron-Secret": secret,
    },
    body: JSON.stringify({ action: "reseed" }),
  });
  if (!res.ok) throw new Error(`reseedSamples: sample-ops returned ${res.status}: ${await res.text()}`);
}
