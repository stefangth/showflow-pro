/**
 * Shared read-only sample workspace: a producer opens the sample from Get running, looks
 * around as admin and as the sample artist, hits one refused write (a single calm toast),
 * and goes back to their own workspace with no sample in the org switcher.
 *
 * Needs the edge runtime (`supabase functions serve`, or the CI stack) for `sample-ops`.
 * The e2e producer lives in the bootstrap org, which is a production workspace, so the
 * production sample (artist Lena Hoffmann) opens. The second test turns the bootstrap org
 * into a sport workspace and opens the US sport sample (Riverside Falcons Basketball).
 */
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loginAs } from "./helpers/auth";
import { seedConsent } from "./helpers/consent";
import { adminClient } from "./helpers/supabase";
import { reseedSamples } from "./helpers/sample";
import { BOOTSTRAP_ORG_ID } from "./helpers/users";
import { TEST_PRODUCER_EMAIL, TEST_PRODUCER_PASSWORD } from "./global-setup";

/** Real EN strings, read from the locale files so copy edits do not silently rot the spec. */
const sample = JSON.parse(readFileSync(resolve(process.cwd(), "src/i18n/locales/en/sample.json"), "utf8"));

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

test.describe("Shared sample workspace", () => {
  test.beforeAll(async () => {
    const { error } = await adminClient()
      .from("organizations")
      .update({ org_kind: "production", org_kind_set_at: null })
      .eq("id", BOOTSTRAP_ORG_ID);
    if (error) throw error;
    await reseedSamples();
  });

  test("open the sample, look around, hit a refused write, and go back", async ({ page }) => {
    await seedConsent(page);
    await loginAs(page, TEST_PRODUCER_EMAIL, TEST_PRODUCER_PASSWORD);
    await expect(page).toHaveURL(/\/(today|get-running)/, { timeout: 15_000 });
    await page.goto("/get-running");

    // Entry card on Get running, then into the sample.
    const card = page.getByTestId("sample-entry-card");
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.getByRole("button", { name: sample.card.button }).click();

    // Banner is up and Today shows data.
    await expect(page.getByText(sample.banner)).toBeVisible({ timeout: 15_000 });
    await page.goto("/today");
    await expect(page.getByText(sample.banner)).toBeVisible();
    await expect(page.locator("[data-feed-row]").first()).toBeVisible({ timeout: 15_000 });

    // Artist view shows the sample artist's open offers (the production sample's artist is Lena Hoffmann).
    await page.getByRole("radio", { name: sample.adminView }).waitFor();
    await page.getByRole("radio", { name: /^artist view$/i }).click();
    await expect(page.getByText("Waiting on you").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^yes, i can do it/i }).first()).toBeVisible();

    // Artist-only pages open in the artist view too (the route gate follows the view, not the
    // admin seat). Use the sidebar: a full page load would drop the in-memory artist view.
    await page.locator("aside").getByRole("link", { name: "Availability" }).click();
    await expect(page).toHaveURL(/\/availability/);
    await expect(page.getByText("Your calendar").first()).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/availability/);
    await page.getByRole("radio", { name: sample.adminView }).click();

    // One write is refused with exactly one calm toast.
    await page.goto("/productions");
    await page.getByRole("button", { name: /^edit /i }).first().click();
    await page.locator("#category").fill("Changed in the sample");
    await page.getByRole("button", { name: /^save/i }).click();
    const toasts = page.locator("[data-sonner-toast]");
    await expect(toasts.filter({ hasText: sample.refusal }).first()).toBeVisible();
    // Sonner keeps a dismissed toast in the DOM while it animates out, so judge the toasts
    // that are still showing: exactly one, and it is the calm refusal (no raw error toast).
    const showing = () =>
      toasts.evaluateAll((els) =>
        els
          .filter((el) => el.getAttribute("data-removed") !== "true")
          .map((el) => ({ text: el.textContent ?? "" })),
      );
    await page.waitForTimeout(1000);
    const now = await showing();
    expect(now.map((t) => t.text)).toEqual([sample.refusal]);

    // The edit dialog stays open after a refused save: close it, then head back.
    await page.keyboard.press("Escape");

    // Back to the real workspace: no banner, Get running again, no sample in the switcher.
    await page.getByRole("button", { name: sample.back }).click();
    await expect(page.getByText(sample.banner)).toHaveCount(0, { timeout: 15_000 });
    await page.goto("/get-running");
    await expect(page.getByTestId("sample-entry-card")).toBeVisible({ timeout: 15_000 });
    // The sidebar (org switcher + account menu) carries no Sample pill, and the switcher's
    // list never offers a sample org (the card's own "Sample" eyebrow is outside the sidebar).
    await expect(page.locator("aside").getByText(sample.pill, { exact: true })).toHaveCount(0);
    const sampleNames = ((await adminClient().from("organizations").select("name").not("sample_kind", "is", null)).data ?? []) as Array<{ name: string }>;
    expect(sampleNames.length).toBeGreaterThan(0);
    for (const { name } of sampleNames) await expect(page.locator("aside").getByText(name)).toHaveCount(0);
  });

  test("a sport workspace opens the US sport sample, in sport words, with a game day rundown", async ({ page }) => {
    const admin = adminClient();
    const { error } = await admin
      .from("organizations")
      .update({ org_kind: "sport", org_kind_set_at: new Date().toISOString() })
      .eq("id", BOOTSTRAP_ORG_ID);
    if (error) throw error;
    try {
      await seedConsent(page);
      await loginAs(page, TEST_PRODUCER_EMAIL, TEST_PRODUCER_PASSWORD);
      await expect(page).toHaveURL(/\/(today|get-running)/, { timeout: 15_000 });
      await page.goto("/get-running");

      const card = page.getByTestId("sample-entry-card");
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole("button", { name: sample.card.button }).click();
      await expect(page.getByText(sample.banner)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Riverside Falcons Basketball").first()).toBeVisible({ timeout: 15_000 });

      // Sport words in the sidebar.
      const nav = page.locator("aside");
      await expect(nav.getByRole("link", { name: /contractors/i }).first()).toBeVisible();
      await expect(nav.getByRole("link", { name: /seasons/i }).first()).toBeVisible();

      // Every game has a rundown: open the first upcoming one.
      const { data: org } = await admin.from("organizations").select("id")
        .eq("sample_kind", "sport").eq("sample_lang", "en").single();
      const { data: game } = await admin.from("show_dates").select("id")
        .eq("org_id", (org as { id: string }).id).order("date").limit(1).single();
      await page.goto(`/run-of-show/${(game as { id: string }).id}`);
      await expect(page.getByText("Halftime show").first()).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("National anthem").first()).toBeVisible();

      await page.getByRole("button", { name: sample.back }).click();
      await expect(page.getByText(sample.banner)).toHaveCount(0, { timeout: 15_000 });
    } finally {
      await admin.from("organizations").update({ org_kind: "production", org_kind_set_at: null }).eq("id", BOOTSTRAP_ORG_ID);
    }
  });
});
