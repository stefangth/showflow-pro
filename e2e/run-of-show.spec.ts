/**
 * Run of show editor: admin builds a two-row running order, an unbooked artist cannot open it.
 *
 * The `run_of_show` module ships DARK (defaultEnabled:false in the entitlements registry), so
 * this spec turns it ON for the bootstrap org the same way hire-orders.spec.ts does for
 * `hire_orders`, and pins it back to the dark default afterwards.
 *
 *   1. Admin opens a date's cockpit, the Run of show tab, "Open editor", "Start blank", adds two
 *      rows (new items default to 300 s, so the durations typed here differ from 5:00 on
 *      purpose: an unchanged value commits nothing), sets row 1 to `10` and row 2 to `15`
 *      (whole minutes) plus a title, and sees the second row start 10 minutes after the
 *      first. The fixture date has session_1 at 20:00, so the rows read 20:00 and 20:10. Row 2
 *      reading 20:10 proves row 1's save and the refetch; it is awaited before the reload,
 *      which proves the rows, title and durations were saved.
 *   2. The seeded artist has NO booking on the date, so the page shows the same not-found state
 *      as a missing date (RLS hides the sheet; the UI does not reveal that the date exists).
 *
 *   3. Start from an earlier date: a second describe seeds its OWN show with an empty target date
 *      and a source date one week earlier at the same venue (spaced and cased differently, to
 *      prove the normalization), the source with a two-row sheet. The editor on the target offers
 *      "Use this", and after the click both copied titles are there. A separate show keeps the
 *      fixture date of test 1 free of copy sources, so its "Start blank" flow is unchanged.
 *
 *   4. Share links: a third describe seeds its own date and sheet (two rows, one linked to an
 *      artist, a visible and a hidden column each carrying a cell value). The admin switches the
 *      visible column off, creates a link in the Share dialog and reads the URL from the Link
 *      ready step. A fresh context with no session opens it and sees both titles but neither the
 *      artist's name nor either column's value. The admin revokes the link and the anonymous
 *      context reloads into the revoked state.
 *
 * Teardown: a BEFORE DELETE trigger on show_dates refuses to delete a date whose sheet has rows
 * (`run_of_show_not_empty`), so the sheet's rows are deleted first, then the shared booking
 * fixture teardown runs.
 */
import { expect, test } from "@playwright/test";
import { adminClient, E2E_TAG, tagEmail } from "./helpers/supabase";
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

    const rows = page.getByRole("row");
    const row2 = rows.filter({ has: page.getByRole("button", { name: "Length, row 2" }) });

    // Whole minutes, both different from the 5:00 default so each one really saves.
    // Enter commits and the cell shows the canonical m:ss form.
    await page.getByRole("button", { name: "Length, row 1" }).click();
    await page.getByRole("textbox", { name: "Length, row 1" }).fill("10");
    await page.getByRole("textbox", { name: "Length, row 1" }).press("Enter");
    await expect(page.getByRole("button", { name: "Length, row 1" })).toHaveText("10:00");
    // Row 2's start is computed from the refetched rows: it only reads 20:10 once row 1's
    // 10 minutes reached the server and came back.
    await expect(row2).toContainText("20:10", { timeout: 10_000 });

    await page.getByRole("button", { name: "Length, row 2" }).click();
    await page.getByRole("textbox", { name: "Length, row 2" }).fill("15");
    await page.getByRole("textbox", { name: "Length, row 2" }).press("Enter");
    await expect(page.getByRole("button", { name: "Length, row 2" })).toHaveText("15:00");

    await page.getByRole("button", { name: "Title, row 1" }).click();
    await page.getByRole("textbox", { name: "Title, row 1" }).fill("Doors and welcome");
    await page.getByRole("textbox", { name: "Title, row 1" }).press("Enter");

    // session_1 is 20:00, so row 1 starts at 20:00 and row 2 ten minutes later.
    await expect(rows.filter({ hasText: "Doors and welcome" })).toContainText("20:00");
    await expect(row2).toContainText("20:10");

    // Persistence: everything survives a reload.
    await page.reload();
    await expect(page.getByRole("button", { name: "Title, row 1" })).toHaveText("Doors and welcome", {
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Length, row 1" })).toHaveText("10:00");
    await expect(page.getByRole("button", { name: "Length, row 2" })).toHaveText("15:00");
    await expect(row2).toContainText("20:10");
  });

  test("an artist with no booking on the date gets the not-found state", async ({ page }) => {
    await loginAsAndAwaitDashboard(page, ARTIST_EMAIL, ARTIST_PASSWORD);
    await page.goto(`/run-of-show/${fixture.showDateId}`);
    await expect(page.getByText("This sheet could not be found.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /^add row$/i })).toHaveCount(0);
  });
});

const COPY_TARGET_ISO = isoDays(62);
const COPY_SOURCE_ISO = isoDays(55);
const COPY_TARGET_VENUE = "Tempodrom  Halle 2";
const COPY_SOURCE_VENUE = "tempodrom halle 2";
const COPY_TITLES = ["Copy test opener", "Copy test finale"];

test.describe("Run of show start from an earlier date", () => {
  let showId: string;
  let targetDateId: string;
  let sourceDateId: string;
  let sourceSheetId: string | null = null;

  test.beforeAll(async () => {
    const admin = adminClient();
    // The first describe's teardown has already removed every e2e show; seed afresh.
    await setRunOfShowEntitlement(true);

    const { data: show, error: showErr } = await admin
      .from("shows")
      .insert({
        program: `${E2E_TAG}-ros-copy-program`,
        sub_program: `${E2E_TAG}-ros-copy-sub`,
        org_id: BOOTSTRAP_ORG_ID,
      })
      .select("id")
      .single();
    if (showErr || !show) throw new Error(`seed copy show failed: ${showErr?.message}`);
    showId = show.id;

    const { data: target, error: targetErr } = await admin
      .from("show_dates")
      .insert({ show_id: showId, date: COPY_TARGET_ISO, session_1: "20:00:00", venue: COPY_TARGET_VENUE })
      .select("id")
      .single();
    if (targetErr || !target) throw new Error(`seed copy target date failed: ${targetErr?.message}`);
    targetDateId = target.id;

    const { data: source, error: sourceErr } = await admin
      .from("show_dates")
      .insert({ show_id: showId, date: COPY_SOURCE_ISO, session_1: "20:00:00", venue: COPY_SOURCE_VENUE })
      .select("id")
      .single();
    if (sourceErr || !source) throw new Error(`seed copy source date failed: ${sourceErr?.message}`);
    sourceDateId = source.id;

    const { data: sheet, error: sheetErr } = await admin
      .from("run_of_show_sheets")
      .insert({ org_id: BOOTSTRAP_ORG_ID, show_date_id: sourceDateId })
      .select("id")
      .single();
    if (sheetErr || !sheet) throw new Error(`seed copy source sheet failed: ${sheetErr?.message}`);
    sourceSheetId = sheet.id;

    const { error: rowsErr } = await admin.from("run_of_show_rows").insert(
      COPY_TITLES.map((title, position) => ({
        org_id: BOOTSTRAP_ORG_ID,
        sheet_id: sheet.id,
        position,
        kind: "item",
        title,
        duration_seconds: 600 + position * 300,
      })),
    );
    if (rowsErr) throw new Error(`seed copy source rows failed: ${rowsErr.message}`);
  });

  test.afterAll(async () => {
    const admin = adminClient();
    const dateIds = [targetDateId, sourceDateId].filter(Boolean);
    try {
      if (dateIds.length > 0) {
        // The show_dates delete guard refuses a date whose sheet has rows: rows, then sheets, then dates.
        const { data: sheets, error: sheetsErr } = await admin
          .from("run_of_show_sheets")
          .select("id")
          .in("show_date_id", dateIds);
        if (sheetsErr) throw sheetsErr;
        const sheetIds = (sheets ?? []).map((s) => (s as { id: string }).id);
        if (sheetIds.length > 0) {
          const { error: rowsErr } = await admin.from("run_of_show_rows").delete().in("sheet_id", sheetIds);
          if (rowsErr) throw rowsErr;
          const { error: sheetDelErr } = await admin.from("run_of_show_sheets").delete().in("id", sheetIds);
          if (sheetDelErr) throw sheetDelErr;
        }
        const { error: datesErr } = await admin.from("show_dates").delete().in("id", dateIds);
        if (datesErr) throw datesErr;
      }
      if (showId) {
        const { error: showErr } = await admin.from("shows").delete().eq("id", showId);
        if (showErr) throw showErr;
      }
    } finally {
      // Never leave the shared bootstrap org with run_of_show enabled; it ships dark.
      await clearRunOfShowEntitlement();
    }
  });

  test.beforeEach(async ({ page }) => {
    await seedConsent(page);
  });

  test("an empty date suggests the earlier date at the same venue and copies its rows", async ({ page }) => {
    expect(sourceSheetId).not.toBeNull();
    await loginAsAndAwaitDashboard(page, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    await page.goto(`/run-of-show/${targetDateId}`);

    // The venue differs in spacing and case between the two dates: the suggestion still shows.
    const panel = page.getByTestId("start-from-panel");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel).toContainText(/Start from .* at tempodrom halle 2/);
    await expect(panel).toContainText("2 rows");

    await panel.getByRole("button", { name: /^use this$/i }).click();

    await expect(page.getByRole("button", { name: "Title, row 1" })).toHaveText(COPY_TITLES[0], {
      timeout: 15_000,
    });
    await expect(page.getByRole("button", { name: "Title, row 2" })).toHaveText(COPY_TITLES[1]);
    await expect(page.getByTestId("start-from-panel")).toHaveCount(0);
  });
});

const SHARE_DATE_ISO = isoDays(70);
const SHARE_TITLES = ["Share test opener", "Share test finale"];
const SHARE_HIDDEN_VALUE = "HIDDEN-LIGHT-CUE-7731";
/** A visible column's value that the link leaves out (Audio switched off before creating). */
const SHARE_OFF_VALUE = "OFF-AUDIO-CUE-5519";
const SHARE_ARTIST_NAME = `${E2E_TAG}-ros-share-artist`;

test.describe("Run of show share link", () => {
  let showId: string;
  let dateId: string;
  let sheetId: string;
  let artistId: string;

  test.beforeAll(async () => {
    const admin = adminClient();
    await setRunOfShowEntitlement(true);

    const { data: show, error: showErr } = await admin
      .from("shows")
      .insert({
        program: `${E2E_TAG}-ros-share-program`,
        sub_program: `${E2E_TAG}-ros-share-sub`,
        org_id: BOOTSTRAP_ORG_ID,
      })
      .select("id")
      .single();
    if (showErr || !show) throw new Error(`seed share show failed: ${showErr?.message}`);
    showId = show.id;

    const { data: date, error: dateErr } = await admin
      .from("show_dates")
      .insert({ show_id: showId, date: SHARE_DATE_ISO, session_1: "20:00:00", venue: "Share test venue" })
      .select("id")
      .single();
    if (dateErr || !date) throw new Error(`seed share date failed: ${dateErr?.message}`);
    dateId = date.id;

    const { data: artist, error: artistErr } = await admin
      .from("artists")
      .insert({ name: SHARE_ARTIST_NAME, org_id: BOOTSTRAP_ORG_ID })
      .select("id")
      .single();
    if (artistErr || !artist) throw new Error(`seed share artist failed: ${artistErr?.message}`);
    artistId = artist.id;

    // One visible column and one hidden column, both with a value on row 1. The link leaves the
    // visible one out, so neither value may reach the share page.
    const { data: sheet, error: sheetErr } = await admin
      .from("run_of_show_sheets")
      .insert({
        org_id: BOOTSTRAP_ORG_ID,
        show_date_id: dateId,
        columns: [
          { key: "audio", label: "Audio", width: 160, visible: true },
          { key: "light", label: "Light", width: 160, visible: false },
        ],
      })
      .select("id")
      .single();
    if (sheetErr || !sheet) throw new Error(`seed share sheet failed: ${sheetErr?.message}`);
    sheetId = sheet.id;

    const { data: rows, error: rowsErr } = await admin
      .from("run_of_show_rows")
      .insert(
        SHARE_TITLES.map((title, position) => ({
          org_id: BOOTSTRAP_ORG_ID,
          sheet_id: sheetId,
          position,
          kind: "item",
          title,
          duration_seconds: 600,
          cells: position === 0 ? { light: SHARE_HIDDEN_VALUE, audio: SHARE_OFF_VALUE } : {},
        })),
      )
      .select("id, position");
    if (rowsErr || !rows) throw new Error(`seed share rows failed: ${rowsErr?.message}`);
    const first = rows.find((r) => r.position === 0);
    if (!first) throw new Error("seed share rows: row 0 missing");
    const { error: linkErr } = await admin
      .from("run_of_show_row_artists")
      .insert({ org_id: BOOTSTRAP_ORG_ID, row_id: first.id, artist_id: artistId });
    if (linkErr) throw new Error(`seed share row artist failed: ${linkErr.message}`);
  });

  test.afterAll(async () => {
    const admin = adminClient();
    try {
      // Links, then rows (row artists cascade), then the sheet, date, artist and show.
      if (sheetId) {
        const steps = [
          await admin.from("run_of_show_share_links").delete().eq("sheet_id", sheetId),
          await admin.from("run_of_show_rows").delete().eq("sheet_id", sheetId),
          await admin.from("run_of_show_sheets").delete().eq("id", sheetId),
        ];
        for (const { error } of steps) if (error) throw error;
      }
      if (dateId) {
        const { error } = await admin.from("show_dates").delete().eq("id", dateId);
        if (error) throw error;
      }
      if (artistId) {
        const { error } = await admin.from("artists").delete().eq("id", artistId);
        if (error) throw error;
      }
      if (showId) {
        const { error } = await admin.from("shows").delete().eq("id", showId);
        if (error) throw error;
      }
    } finally {
      // Never leave the shared bootstrap org with run_of_show enabled; it ships dark.
      await clearRunOfShowEntitlement();
    }
  });

  test.beforeEach(async ({ page }) => {
    await seedConsent(page);
  });

  test("a share link shows the running order without private data until it is revoked", async ({
    page,
    browser,
  }) => {
    await loginAsAndAwaitDashboard(page, TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD);
    await page.goto(`/run-of-show/${dateId}`);
    await expect(page.getByRole("button", { name: "Title, row 1" })).toHaveText(SHARE_TITLES[0], {
      timeout: 15_000,
    });

    await page.getByRole("button", { name: /^share$/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("switch", { name: "Audio" }).click();
    await dialog.getByRole("button", { name: /^create link$/i }).click();

    // Only a hash is stored: the full link is shown once, on the Link ready step.
    const copyNow = dialog.getByTestId("share-copy-now");
    const linkText = copyNow.getByText(/\/run-of-show\/share\/[A-Za-z0-9_-]+/);
    await expect(linkText).toBeVisible({ timeout: 15_000 });
    const shareUrl = ((await linkText.textContent()) ?? "").trim();
    expect(shareUrl).toMatch(/^http.*\/run-of-show\/share\//);

    // A fresh context carries no session, cookies or storage from the admin.
    const anonContext = await browser.newContext();
    try {
      const anon = await anonContext.newPage();
      await seedConsent(anon);
      await anon.goto(shareUrl);
      await expect(anon.getByText(SHARE_TITLES[0])).toBeVisible({ timeout: 20_000 });
      await expect(anon.getByText(SHARE_TITLES[1])).toBeVisible();
      const body = (await anon.locator("body").innerText()) + (await anon.content());
      expect(body).not.toContain(SHARE_ARTIST_NAME);
      expect(body).not.toContain(SHARE_HIDDEN_VALUE);
      expect(body).not.toContain(SHARE_OFF_VALUE);

      // Revoke as admin from the new link's ··· menu on Link ready. Revoking the new link goes
      // back to the form, whose Active links list is then empty.
      await copyNow.getByRole("button", { name: /^actions for/i }).first().click();
      await page.getByRole("menuitem", { name: /^revoke$/i }).click();
      await expect(copyNow).toHaveCount(0, { timeout: 15_000 });
      await dialog.getByRole("button", { name: /^active links/i }).click();
      await expect(dialog.getByText("No active links.")).toBeVisible({ timeout: 15_000 });

      // The function caches a resolved link for a short while (about 45 s), so reload until the
      // revoked state shows instead of asserting on the first load.
      await expect(async () => {
        await anon.reload();
        await expect(anon.getByText("This link was switched off.")).toBeVisible({ timeout: 5_000 });
      }).toPass({ timeout: 120_000, intervals: [5_000] });
      await expect(anon.getByText(SHARE_TITLES[0])).toHaveCount(0);
    } finally {
      await anonContext.close();
    }
  });
});
