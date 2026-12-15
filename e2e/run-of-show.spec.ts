/**
 * Run of show editor: admin builds a two-row running order, an unbooked artist cannot open it.
 *
 * The `run_of_show` module ships DARK (defaultEnabled:false in the entitlements registry), so
 * this spec turns it ON for the bootstrap org the same way hire-orders.spec.ts does for
 * `hire_orders`, and pins it back to the dark default afterwards.
 *
 *   1. Admin opens a date's cockpit, the Run of show tab, "Open editor", "Start blank", adds two
 *      rows, types durations `5` and `10` (whole minutes) plus a title, and sees the second
 *      row start 5 minutes after the first. The fixture date has session_1 at 20:00, so the rows
 *      read 20:00 and 20:05. A reload proves the rows, title and durations were saved.
 *   2. The seeded artist has NO booking on the date, so the page shows the same not-found state
 *      as a missing date (RLS hides the sheet; the UI does not reveal that the date exists).
 *
 * Teardown: a BEFORE DELETE trigger on show_dates refuses to delete a date whose sheet has rows
 * (`run_of_show_not_empty`), so the sheet's rows are deleted first, then the shared booking
 * fixture teardown runs.
 */
import { expect, test } from "@playwright/test";
import { adminClient, tagEmail } from "./helpers/supabase";
import { BOOTSTRAP_ORG_ID, deleteUserByEmail } from "./helpers/users";
import { loginAsAndAwaitDashboard, navViaSidebar } from "./helpers/auth";
import { openBookingsDate } from "./helpers/bookingsUi";
import { seedConsent } from "./helpers/consent";
import { TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD } from "./global-setup";
import { cleanupBookingFixture, seedBookingFixture, type BookingFixture } from "./helpers/booking";

const ARTIST_EMAIL = tagEmail("artist-run-of-show", Date.now());
const ARTIST_PASSWORD = "E2eRunOfShowArtist!1";

function isoDays(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
const DATE_ISO = isoDays(41);

let fixture: BookingFixture;

async function setRunOfShowEntitlement(enabled: boolean): Promise<void> {
  const { error } = await adminClient()
    .from("org_entitlements")
    .upsert({ org_id: BOOTSTRAP_ORG_ID, feature: "run_of_show", enabled }, { onConflict: "org_id,feature" });
  if (error) throw error;
}

async function clearRunOfShowEntitlement(): Promise<void> {
  const { error } = await adminClient()
    .from("org_entitlements")
    .delete()
    .match({ org_id: BOOTSTRAP_ORG_ID, feature: "run_of_show" });
  if (error) throw error;
}

/** Delete the date's sheet rows so the show_dates delete guard lets the fixture teardown through. */
async function deleteSheetRows(showDateId: string): Promise<void> {
  const admin = adminClient();
  const { data: sheets } = await admin.from("run_of_show_sheets").select("id").eq("show_date_id", showDateId);
  const ids = (sheets ?? []).map((s) => (s as { id: string }).id);
  if (ids.length === 0) return;
  const { error } = await admin.from("run_of_show_rows").delete().in("sheet_id", ids);
  if (error) throw error;
}

test.describe.configure({ mode: "serial" });

test.describe("Run of show editor", () => {
  test.beforeAll(async () => {
    await deleteUserByEmail(ARTIST_EMAIL);
    fixture = await seedBookingFixture({
      artistEmail: ARTIST_EMAIL,
      artistPassword: ARTIST_PASSWORD,
      dateISO: DATE_ISO,
    });
    await setRunOfShowEntitlement(true);
  });

  test.afterAll(async () => {
    await deleteSheetRows(fixture.showDateId);
    await cleanupBookingFixture();
    // Never leave the shared bootstrap org with run_of_show enabled; it ships dark.
    await clearRunOfShowEntitlement();
    await deleteUserByEmail(ARTIST_EMAIL);
  });

  test.beforeEach(async ({ page }) => {
    await seedConsent(page);
  });

  test("admin starts a blank sheet, adds two rows and sees times follow durations", async ({ page }) => {
    await loginAsAndAwaitDashboard(page, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    await navViaSidebar(page, /^dates$/i);
    await openBookingsDate(page, { showDateId: fixture.showDateId, dateISO: DATE_ISO });

    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: /^run of show$/i }).click();
    await dialog.getByRole("button", { name: /^open editor$/i }).click();

    await expect(page).toHaveURL(new RegExp(`/run-of-show/${fixture.showDateId}$`));
    await page.getByRole("button", { name: /^start blank$/i }).click();

    const addRow = page.getByRole("button", { name: /^add row$/i });
    await expect(addRow).toBeVisible({ timeout: 15_000 });
    await addRow.click();
    await expect(page.getByRole("button", { name: "Length, row 1" })).toBeVisible({ timeout: 10_000 });
    await addRow.click();
    await expect(page.getByRole("button", { name: "Length, row 2" })).toBeVisible({ timeout: 10_000 });

    // Whole minutes: 5 then 10. Enter commits and the cell shows the canonical m:ss form.
    await page.getByRole("button", { name: "Length, row 1" }).click();
    await page.getByRole("textbox", { name: "Length, row 1" }).fill("5");
    await page.getByRole("textbox", { name: "Length, row 1" }).press("Enter");
    await expect(page.getByRole("button", { name: "Length, row 1" })).toHaveText("5:00");

    await page.getByRole("button", { name: "Length, row 2" }).click();
    await page.getByRole("textbox", { name: "Length, row 2" }).fill("10");
    await page.getByRole("textbox", { name: "Length, row 2" }).press("Enter");
    await expect(page.getByRole("button", { name: "Length, row 2" })).toHaveText("10:00");

    await page.getByRole("button", { name: "Title, row 1" }).click();
    await page.getByRole("textbox", { name: "Title, row 1" }).fill("Doors and welcome");
    await page.getByRole("textbox", { name: "Title, row 1" }).press("Enter");

    // session_1 is 20:00, so row 1 starts at 20:00 and row 2 five minutes later.
    const rows = page.getByRole("row");
    await expect(rows.filter({ hasText: "Doors and welcome" })).toContainText("20:00");
    await expect(rows.filter({ has: page.getByRole("button", { name: "Length, row 2" }) })).toContainText("20:05");

    // Persistence: everything survives a reload.
    await page.reload();
    await expect(page.getByRole("button", { name: "Title, row 1" })).toHaveText("Doors and welcome", {
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Length, row 1" })).toHaveText("5:00");
    await expect(page.getByRole("button", { name: "Length, row 2" })).toHaveText("10:00");
    await expect(rows.filter({ has: page.getByRole("button", { name: "Length, row 2" }) })).toContainText("20:05");
  });

  test("an artist with no booking on the date gets the not-found state", async ({ page }) => {
    await loginAsAndAwaitDashboard(page, ARTIST_EMAIL, ARTIST_PASSWORD);
    await page.goto(`/run-of-show/${fixture.showDateId}`);
    await expect(page.getByText("This sheet could not be found.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^add row$/i })).toHaveCount(0);
  });
});
