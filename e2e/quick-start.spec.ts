/**
 * Quick start on /get-running, per workspace type. Each test builds a fresh org (its own
 * admin, no shared bootstrap data), seeds the setup the first steps would produce (a
 * production, a city, a dated and timed show date, its part count), then drives the rest
 * through the UI: staffing adds its people (the automatic Everyone team ranks first) and sends;
 * production names a main cast and sends. The ask is verified in the database: a
 * `suggested` booking exists for a person who was asked.
 */
import { expect, test, type Page } from "@playwright/test";
import { adminClient, tagEmail } from "./helpers/supabase";
import { createConfirmedUser } from "./helpers/users";
import { cleanupSeededDemoOrg, type SeededDemoOrg } from "./helpers/demo";
import { loginAs } from "./helpers/auth";
import { seedConsent } from "./helpers/consent";

type Kind = "staffing" | "production";

interface QuickStartOrg extends SeededDemoOrg {
  showDateId: string;
  artistIds: string[];
}

function isoDays(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** A fresh org of the given kind with one admin, one production (2 main slots), one city and
 *  one future date with a time and that city. Artists are added by the caller, after the
 *  city exists, in the order the step they belong to would add them. */
async function createQuickStartOrg(kind: Kind): Promise<QuickStartOrg> {
  const admin = adminClient();
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const adminEmail = tagEmail("quick-start-admin", stamp);
  const adminPassword = "E2eQuickStart!1";
  const user = await createConfirmedUser(adminEmail, adminPassword);

  const { data: org, error: orgErr } = await admin
    .from("organizations")
    .insert({ name: `E2E Quick start ${stamp}`, slug: `e2e-quick-start-${stamp}`, org_kind: kind })
    .select("id")
    .single();
  if (orgErr || !org) throw new Error(`org insert failed: ${orgErr?.message}`);
  const orgId = (org as { id: string }).id;
  const seed: QuickStartOrg = { orgId, adminEmail, adminPassword, adminUserId: user.id, showDateId: "", artistIds: [] };

  try {
    const { error: entErr } = await admin
      .from("org_entitlements")
      .upsert({ org_id: orgId, feature: "booking_flow", enabled: true }, { onConflict: "org_id,feature" });
    if (entErr) throw new Error(`entitlement failed: ${entErr.message}`);
    const { error: memErr } = await admin.from("org_memberships").insert({ org_id: orgId, user_id: user.id, role: "admin" });
    if (memErr) throw new Error(`membership failed: ${memErr.message}`);

    const { data: city, error: cityErr } = await admin
      .from("cities").insert({ name: "Quickville", org_id: orgId }).select("id").single();
    if (cityErr || !city) throw new Error(`city failed: ${cityErr?.message}`);
    const { data: show, error: showErr } = await admin
      .from("shows")
      .insert({ program: "Quick Gala", sub_program: "Evening", org_id: orgId, main_cast_slots: 2 })
      .select("id").single();
    if (showErr || !show) throw new Error(`show failed: ${showErr?.message}`);
    const { data: date, error: dateErr } = await admin
      .from("show_dates")
      .insert({ show_id: show.id, org_id: orgId, city_id: city.id, date: isoDays(30), session_1: "20:00:00" })
      .select("id").single();
    if (dateErr || !date) throw new Error(`show date failed: ${dateErr?.message}`);
    seed.showDateId = date.id;

    for (const name of ["Ada Quick", "Bo Quick"]) {
      const { data: artist, error: artistErr } = await admin
        .from("artists")
        .insert({ name, email: tagEmail("quick-artist", `${stamp}-${name[0]}`), org_id: orgId, status: "active" })
        .select("id").single();
      if (artistErr || !artist) throw new Error(`artist failed: ${artistErr?.message}`);
      seed.artistIds.push(artist.id);
    }
    return seed;
  } catch (e) {
    await cleanupSeededDemoOrg(seed);
    throw e;
  }
}

async function openQuickStart(page: Page, seed: QuickStartOrg): Promise<void> {
  await seedConsent(page);
  await loginAs(page, seed.adminEmail, seed.adminPassword);
  await expect(page).toHaveURL(/\/(today|get-running)/, { timeout: 15_000 });
  await page.goto("/get-running");
  await expect(page.getByTestId("quick-start-card")).toBeVisible({ timeout: 15_000 });
}

async function suggestedFor(seed: QuickStartOrg): Promise<string[]> {
  const { data, error } = await adminClient()
    .from("bookings").select("artist_id, status").eq("show_date_id", seed.showDateId).eq("status", "suggested");
  if (error) throw error;
  return (data ?? []).map((b) => b.artist_id as string);
}

test.describe.configure({ mode: "serial" });

test.describe("Quick start", () => {
  let seed: QuickStartOrg | undefined;
  test.afterEach(async () => {
    await cleanupSeededDemoOrg(seed);
    seed = undefined;
  });

  test("staffing: five steps, Everyone is ranked first, the ask reaches a staff member", async ({ page }) => {
    seed = await createQuickStartOrg("staffing");

    // The first active artist created the automatic team and ranked it in the city.
    const { data: everyone } = await adminClient()
      .from("casts").select("id, auto_kind, auto_sync").eq("org_id", seed.orgId).eq("auto_kind", "everyone");
    expect(everyone).toHaveLength(1);
    expect(everyone?.[0].auto_sync).toBe(true);

    await openQuickStart(page, seed);
    const chips = page.getByTestId("quick-start-chip");
    await expect(chips).toHaveCount(5);
    await expect(page.locator('[data-testid="quick-start-chip"][data-key="main_cast"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="quick-start-chip"][data-state="done"]')).toHaveCount(4);
    await expect(page.locator('[data-testid="quick-start-chip"][data-key="send"][data-state="current"]')).toHaveCount(1);

    await page.getByRole("button", { name: /^continue: send first ask/i }).click();
    await expect(page.getByText(/asked first/i)).toBeVisible();
    await expect(page.getByText(/everyone/i).first()).toBeVisible();
    const send = page.getByRole("button", { name: /^send the ask$/i });
    await expect(send).toBeEnabled({ timeout: 15_000 });
    await send.click();
    await expect(page.getByText(/first ask sent/i)).toBeVisible({ timeout: 15_000 });

    const asked = await suggestedFor(seed);
    expect(asked.length).toBeGreaterThan(0);
    for (const id of asked) expect(seed.artistIds).toContain(id);
  });

  test("production: six steps including the main cast, then the ask is sent", async ({ page }) => {
    seed = await createQuickStartOrg("production");

    // Production orgs get no automatic team.
    const { data: casts } = await adminClient().from("casts").select("id").eq("org_id", seed.orgId);
    expect(casts ?? []).toHaveLength(0);

    await openQuickStart(page, seed);
    await expect(page.getByTestId("quick-start-chip")).toHaveCount(6);
    await expect(page.locator('[data-testid="quick-start-chip"][data-state="done"]')).toHaveCount(4);
    await expect(page.locator('[data-testid="quick-start-chip"][data-key="main_cast"][data-state="current"]')).toHaveCount(1);

    await page.getByRole("button", { name: /^continue: main /i }).click();
    await page.getByLabel("Ada Quick").check();
    await page.getByRole("button", { name: /^continue$/i, disabled: false }).click();

    // The wizard moves on to the send step by itself; the main cast is now ranked first.
    const send = page.getByRole("button", { name: /^send the ask$/i });
    await expect(send).toBeEnabled({ timeout: 15_000 });
    await send.click();
    await expect(page.getByText(/first ask sent/i)).toBeVisible({ timeout: 15_000 });

    const asked = await suggestedFor(seed);
    expect(asked).toEqual([seed.artistIds[0]]);
  });
});
