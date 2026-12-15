/**
 * Demo Mode helpers for E2E. Builds a fresh `is_demo` org seeded at full volume with a
 * brand-new admin user as its only member, so the spec never depends on (or collides with)
 * any hand-made demo org. Mirrors what `flag_and_seed` in supabase/functions/demo-ops does
 * (flag, enable entitlements, wipe, seed), but straight through the service-role client.
 */
import { createClient } from "@supabase/supabase-js";
import { adminClient, tagEmail } from "./supabase";
import { createConfirmedUser, findUserByEmail } from "./users";

export interface SeededDemoOrg {
  orgId: string;
  adminEmail: string;
  adminPassword: string;
  adminUserId: string;
}

export async function createSeededDemoOrg(): Promise<SeededDemoOrg> {
  const admin = adminClient();
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const adminEmail = tagEmail("demo-admin", stamp);
  const adminPassword = "E2eDemoAdmin!1";

  const user = await createConfirmedUser(adminEmail, adminPassword);
  let orgId = "";
  try {
    return await buildSeededDemoOrg(admin, stamp, adminEmail, adminPassword, user.id, (id) => {
      orgId = id;
    });
  } catch (e) {
    // Partial setup must not leak a user or org when a later step fails.
    await cleanupSeededDemoOrg({ orgId, adminEmail, adminPassword, adminUserId: user.id });
    throw e;
  }
}

async function buildSeededDemoOrg(
  admin: ReturnType<typeof adminClient>,
  stamp: string,
  adminEmail: string,
  adminPassword: string,
  userId: string,
  onOrgCreated: (orgId: string) => void,
): Promise<SeededDemoOrg> {
  const user = { id: userId };
  const { data: org, error: orgErr } = await admin
    .from("organizations")
    .insert({ name: `E2E Demo ${stamp}`, slug: `e2e-demo-${stamp}` })
    .select("id")
    .single();
  if (orgErr || !org) throw new Error(`createSeededDemoOrg: org insert failed: ${orgErr?.message}`);
  const orgId = (org as { id: string }).id;
  onOrgCreated(orgId);

  const { error: flagErr } = await admin.from("organizations").update({ is_demo: true }).eq("id", orgId);
  if (flagErr) throw new Error(`createSeededDemoOrg: is_demo flag failed: ${flagErr.message}`);

  const { error: entErr } = await admin.from("org_entitlements").upsert(
    [
      { org_id: orgId, feature: "hire_orders", enabled: true },
      { org_id: orgId, feature: "booking_flow", enabled: true },
      { org_id: orgId, feature: "run_of_show", enabled: true },
    ],
    { onConflict: "org_id,feature" },
  );
  if (entErr) throw new Error(`createSeededDemoOrg: entitlements failed: ${entErr.message}`);

  const { error: memErr } = await admin
    .from("org_memberships")
    .insert({ org_id: orgId, user_id: user.id, role: "admin" });
  if (memErr) throw new Error(`createSeededDemoOrg: membership failed: ${memErr.message}`);

  const { error: wipeErr } = await admin.rpc("wipe_demo_org", { p_org: orgId });
  if (wipeErr) throw new Error(`createSeededDemoOrg: wipe failed: ${wipeErr.message}`);
  const { error: seedErr } = await admin.rpc("seed_demo_org", {
    p_org: orgId,
    p_volume: "full",
    p_actor: user.id,
  });
  if (seedErr) throw new Error(`createSeededDemoOrg: seed failed: ${seedErr.message}`);

  return { orgId, adminEmail, adminPassword, adminUserId: user.id };
}

/**
 * Delete the demo org and its admin. `delete_org` is super-admin-only (it checks
 * auth.uid(), which the service role does not have), so the user is briefly made a
 * platform admin and calls it with their own session. Best effort: cleanup must never
 * mask a test failure.
 */
export async function cleanupSeededDemoOrg(seed: SeededDemoOrg | undefined): Promise<void> {
  if (!seed) return;
  const admin = adminClient();
  try {
    const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
    const anon = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
    if (url && anon && seed.orgId) {
      await admin.from("platform_admins").upsert({ user_id: seed.adminUserId });
      const userClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
      const { error: signErr } = await userClient.auth.signInWithPassword({
        email: seed.adminEmail,
        password: seed.adminPassword,
      });
      if (!signErr) {
        const { error } = await userClient.rpc("delete_org", { p_org: seed.orgId });
        if (error) console.warn("cleanupSeededDemoOrg: delete_org failed:", error.message);
      }
      await admin.from("platform_admins").delete().eq("user_id", seed.adminUserId);
    }
  } catch (e) {
    console.warn("cleanupSeededDemoOrg: org cleanup threw:", (e as Error).message);
  }
  try {
    const existing = await findUserByEmail(seed.adminEmail);
    if (existing) await admin.auth.admin.deleteUser(existing.id);
  } catch (e) {
    console.warn("cleanupSeededDemoOrg: user cleanup threw:", (e as Error).message);
  }
}
