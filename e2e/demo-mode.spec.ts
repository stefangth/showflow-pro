/**
 * Demo Mode: walks the whole sales script (SEASON_HANDOVER) through the real UI.
 *
 * A fresh `is_demo` org is created and seeded per run (helpers/demo.ts), so the spec
 * depends on no hand-made demo org. Serial: each step builds on the previous one's data
 * (cues mutate the seed). Cues are run by clicking the rail's cue buttons, never by SQL.
 * The rail is `hidden xl:flex`, so the viewport is at least 1440 wide.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginAs } from "./helpers/auth";
import { seedConsent } from "./helpers/consent";
import { cleanupSeededDemoOrg, createSeededDemoOrg, type SeededDemoOrg } from "./helpers/demo";
import { adminClient } from "./helpers/supabase";
import { SEASON_HANDOVER, CUE_LABELS } from "../src/lib/demo/scenes";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Real EN strings, read from the locale files so copy edits do not silently rot the spec. */
const loadEn = (ns: string) =>
  JSON.parse(readFileSync(resolve(process.cwd(), `src/i18n/locales/en/${ns}.json`), "utf8"));
const today = loadEn("today");
const artists = loadEn("artists");
const demo = loadEn("demo");
const runOfShow = loadEn("runOfShow");

test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 1440, height: 900 } });

const scene = (i: number) => SEASON_HANDOVER[i - 1];
const sceneTitle = (i: number) => scene(i).title.en;
const cue = (id: keyof typeof CUE_LABELS) => CUE_LABELS[id].en;
const headline = (n: number) => today.header.headline_other.replace("{{count}}", String(n));

let seed: SeededDemoOrg;
let page: Page;

const rail = () => page.locator("aside").filter({ hasText: "Demo script" });
const toast = () => page.locator("[data-sonner-toast]");
const feedRows = () => page.locator("[data-feed-row]");
const h1 = () => page.getByRole("heading", { level: 1 });
/** Elements the demo spotlight marked for a scene or a cue (DemoSpotlight). */
const spot = (kind: "scene" | "cue", anchor: string, on: Page = page) =>
  on.locator(`[data-demo-spot="${kind}"][data-demo-anchor="${anchor}"]`);
const demoBar = (): Locator =>
  page.getByText("Demo mode", { exact: true }).locator('xpath=ancestor::div[contains(@class,"bg-primary/5")][1]');

async function goToScene(n: number): Promise<void> {
  await rail().getByRole("button", { name: new RegExp(sceneTitle(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
}

async function runCue(id: keyof typeof CUE_LABELS): Promise<void> {
  await rail().getByRole("button", { name: cue(id), exact: true }).click();
}

test.beforeAll(async ({ browser }) => {
  seed = await createSeededDemoOrg();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  await seedConsent(page);
  await page.addInitScript((orgId) => {
    try {
      localStorage.setItem("showflow.currentOrg", orgId);
    } catch {
      /* ignore */
    }
  }, seed.orgId);
});

test.afterAll(async () => {
  await page?.context().close();
  await cleanupSeededDemoOrg(seed);
});

test("1. login lands on Today with the demo chrome", async () => {
  await loginAs(page, seed.adminEmail, seed.adminPassword);
  await expect(page).toHaveURL(/\/today$/, { timeout: 20_000 });
  await expect(h1()).toHaveText(headline(3), { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /get running/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /get running/i })).toHaveCount(0);
  await expect(page.locator("div").filter({ hasText: /^DEMO$/ }).first()).toBeVisible();
  await expect(page.getByText("Demo mode", { exact: true })).toBeVisible();
});

test("2. scene 2 navigates to the dates board", async () => {
  await goToScene(2);
  await expect(page).toHaveURL(/\/dates/);
  // The board lists dates: at least one row-ish date link/button beyond the chrome.
  await expect(page.getByText(/Hamlet/i).first()).toBeVisible({ timeout: 15_000 });
  // The spotlight rings what the scene is about.
  await expect(spot("scene", "bookings.needsYou").first()).toBeVisible();
});

test("3. scene 3: Artist accepts puts Yasmin first in the feed, once", async () => {
  await goToScene(3);
  await expect(page).toHaveURL(/\/today$/);
  await expect(h1()).toBeVisible();

  await runCue("artist_accepts_offer");
  await expect(toast().filter({ hasText: demo.cue.done.replace("{{cue}}", cue("artist_accepts_offer")) })).toBeVisible();
  const first = feedRows().first();
  await expect(first).toContainText("Yasmin Aydın", { timeout: 15_000 });
  await expect(first).toContainText(today.feed.justNow);
  // The spotlight rings the row the cue changed, and labels it.
  // Only the row the cue produced: not the earlier ask about the same booking.
  await expect(spot("cue", "today.feedRow")).toHaveCount(1);
  await expect(spot("cue", "today.feedRow")).toContainText("Yasmin Aydın");
  await expect(spot("cue", "today.feedRow")).toHaveAttribute(
    "data-demo-label",
    demo.highlight.changedBy.replace("{{cue}}", cue("artist_accepts_offer")),
  );

  await runCue("artist_accepts_offer");
  await expect(
    toast().filter({ hasText: demo.cue.alreadyDone.replace("{{cue}}", cue("artist_accepts_offer")).split(".")[0] }),
  ).toBeVisible();
  await expect(feedRows().filter({ hasText: "Yasmin Aydın" })).toHaveCount(1);
});

/** The at-risk card's line for one artist whose offer lapsed (today.json `atRisk.lapsed_one`). */
const lapsedLine = (name: string) =>
  today.atRisk.lapsed_one.replace("{{time}}", "17:00").replace("{{names}}", name);

test("4. scene 3: Run clock to 17:00 lapses two unanswered offers", async () => {
  await runCue("run_clock_to_1700");
  // One lapsed offer per card, so the singular line, once on each of the two new cards.
  await expect(page.getByText(lapsedLine("Elisa Brandt"))).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByText(lapsedLine("Marco Reinsdorf"))).toHaveCount(1);
  await expect(page.getByText(today.atRisk.lapsed_one.split(".")[0].replace("{{time}}", "17:00"))).toHaveCount(2);
  await expect(h1()).toHaveText(headline(5), { timeout: 15_000 });
  await expect(demoBar()).toContainText("17:00");
  // Both lapsed dates are ringed, nothing else.
  await expect(spot("cue", "today.atRisk")).toHaveCount(2);
});

test("5. scene 3: Drop notifications opens the bell", async () => {
  await runCue("drop_notifications");
  // EN notification text, as run_demo_cue('drop_notifications') writes it
  // (migration 20261201101352_demo_polish; pinned in demo_cue_results.test.sql).
  await expect(page.getByText("Offers lapsed").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Two offers lapsed at 17:00.").first()).toBeVisible();
});

test("6. scene 4 shows the artist side with dates", async () => {
  await page.keyboard.press("Escape");
  await goToScene(4);
  await expect(page).toHaveURL(/\/availability/);
  // Persona is the artist, linked to a roster profile: not the unlinked empty state.
  await expect(page.getByText(artists.unlinked.body.split(".")[0], { exact: false })).toHaveCount(0);
  // Lena's staged hold and offer sit on Carmen dates.
  await expect(page.getByText(/Carmen/i).first()).toBeVisible({ timeout: 15_000 });
});

test("7. scene 5: Issue is refused until Fill the date has run, then drafts and sends", async () => {
  // The Drafted row and the Sent toast both wait on generate-hire-orders, which can be a
  // cold edge function here (about 1 run in 8 took longer than 20s). Give each of those
  // waits 45s, and the test room for both.
  test.setTimeout(150_000);
  await goToScene(5);
  await expect(page).toHaveURL(/\/today$/);
  await expect(h1()).toHaveText(headline(5), { timeout: 15_000 });

  // Issue first: refused with an info toast that names the prior cue.
  await runCue("issue_hire_order");
  await expect(toast().filter({ hasText: cue("fill_date") })).toBeVisible();

  await runCue("fill_date");
  // Without reload: the async draft lands and the headline drops by one.
  await expect(h1()).toHaveText(headline(4), { timeout: 15_000 });
  await expect(feedRows().filter({ hasText: /Drafted/ }).first()).toBeVisible({ timeout: 45_000 });
  // The drafts live on the Contracts page: its menu item gets the ring.
  await expect(spot("cue", "nav.contracts")).toBeVisible();

  await runCue("issue_hire_order");
  await expect(toast().filter({ hasText: /Sent/ }).first()).toBeVisible({ timeout: 45_000 });
  // Exactly one send reached the outbox.
  // The exact sr-only text, so "11 new sends" cannot satisfy it.
  await expect(
    demoBar()
      .getByRole("button", { name: new RegExp(demo.outbox.open) })
      .locator(".sr-only"),
  ).toHaveText(demo.outbox.newCount_one.replace("{{count}}", "1"));
  // Open the contract first: that button keeps the toast up, while Open the email
  // (sonner's cancel slot) always closes it.
  await toast().getByRole("button", { name: demo.cue.openContract.replace("{{hireOrder}}", "contract") }).first().click();
  await expect(page).toHaveURL(/\/contracts\/[0-9a-f-]+$/, { timeout: 15_000 });
  await toast().getByRole("button", { name: demo.cue.openEmail }).first().click();
  // Script free, but popups allowed so the email's View and download button works.
  await expect(page.locator('iframe[sandbox~="allow-popups"]')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
});

test("8. scene 6 opens the booking settings", async () => {
  await goToScene(6);
  await expect(page).toHaveURL(/\/settings\?tab=booking/);
  await expect(page.getByText("Answer by (h)")).toBeVisible({ timeout: 15_000 });
});

let sandboxUrl = "";

test("9. scene 7: the sandbox link opens with no login and leaks no raw codes", async ({ browser }) => {
  await goToScene(7);
  await demoBar().getByRole("button", { name: /Sandbox link/ }).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const url = page.getByText(/\/sandbox\/[A-Za-z0-9_-]+/).first();
  await expect(url).toBeVisible({ timeout: 15_000 });
  sandboxUrl = ((await url.textContent()) ?? "").trim();
  expect(sandboxUrl).toMatch(/^http.*\/sandbox\//);

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const anon = await ctx.newPage();
    await seedConsent(anon);
    await anon.goto(sandboxUrl);
    await expect(anon.locator("body")).not.toContainText(/loading/i, { timeout: 20_000 });
    await expect(anon.getByRole("heading").first()).toBeVisible({ timeout: 20_000 });
    const text = await anon.locator("body").innerText();
    expect(text.length).toBeGreaterThan(50);
    for (const raw of ["partially_filled", "soft_booked", "fully_filled", "Untitled"]) {
      expect(text, `sandbox page leaks "${raw}"`).not.toContain(raw);
    }
  } finally {
    await ctx.close();
  }
  await page.keyboard.press("Escape");
});

test("10. reset returns the script to scene 1 and the headline to 3", async () => {
  await demoBar().getByRole("button", { name: demo.reset.button.replace("{{code}}", "EN"), exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: demo.reset.confirm, exact: true }).click();
  await expect(toast().filter({ hasText: "Demo reset" })).toBeVisible({ timeout: 30_000 });
  await expect(rail().getByText("1 / 7")).toBeVisible({ timeout: 15_000 });
  await goToScene(1);
  await expect(page).toHaveURL(/\/today$/);
  await expect(h1()).toHaveText(headline(3), { timeout: 15_000 });
});

test("11. pop out: the script leaves the shared window and drives it from its own", async () => {
  const [popout] = await Promise.all([
    page.waitForEvent("popup"),
    rail().getByRole("button", { name: demo.popout.popOut, exact: true }).click(),
  ]);
  await popout.waitForLoadState();
  await expect(popout).toHaveURL(/\/demo\/script$/);
  // The shared window keeps only the outbox: no rail, no operator bar.
  await expect(rail()).toHaveCount(0);
  await expect(page.getByText("Demo mode", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Outbox/i })).toBeVisible();

  // Picking a scene in the pop-out changes the page in the shared window.
  const popRail = popout.locator("aside").filter({ hasText: "Demo script" });
  await popRail.getByRole("button", { name: new RegExp(sceneTitle(2)) }).click();
  await expect(page).toHaveURL(/\/dates/, { timeout: 15_000 });

  // A cue fired in the pop-out rings the row in the shared window; the pop-out draws nothing.
  await popRail.getByRole("button", { name: new RegExp(sceneTitle(3)) }).click();
  await expect(page).toHaveURL(/\/today$/, { timeout: 15_000 });
  await popRail.getByRole("button", { name: cue("artist_accepts_offer"), exact: true }).click();
  await expect(spot("cue", "today.feedRow").filter({ hasText: "Yasmin Aydın" })).toHaveCount(1, { timeout: 15_000 });
  await expect(popout.locator("[data-demo-spot]")).toHaveCount(0);

  // Dock back: the rail returns to the shared window, on the scene the pop-out chose.
  await popRail.getByRole("button", { name: demo.popout.dockBack, exact: true }).click();
  await expect(rail().getByText("3 / 7")).toBeVisible({ timeout: 15_000 });
});

test("12. scene 3: after 17:00 the ladder opens Cast 2 and the date turns calm", async () => {
  // After test 10's reset, test 11 ran only Artist accepts, which leaves the at-risk
  // dates and the 17:00 cue untouched.
  await goToScene(3);
  await expect(page).toHaveURL(/\/today$/);
  await runCue("run_clock_to_1700");
  await expect(h1()).toHaveText(headline(5), { timeout: 15_000 });

  // Elisa's date: its card offers the next rung of the ladder, the seeded Cast 2.
  const elisaCard = page.locator("div.shadow-elev3").filter({ hasText: lapsedLine("Elisa Brandt") });
  const openCast2 = today.atRisk.openCastTitle.replace("{{castName}}", "Cast 2");
  const option = elisaCard
    .locator("div")
    .filter({ has: page.getByText(openCast2, { exact: true }) })
    .filter({ has: page.getByRole("button", { name: today.atRisk.doThis, exact: true }) })
    .last();
  await expect(option).toBeVisible({ timeout: 15_000 });
  const title = (await elisaCard.locator("p.text-title-sm").textContent()) ?? "";
  expect(title).not.toBe("");
  await option.getByRole("button", { name: today.atRisk.doThis, exact: true }).click();

  // Cast 2 was asked: the toast says so. Four running asks now cover the date,
  // so it leaves the things that need a human and turns into the calm
  // "Waiting on answers" card (one at-risk rule: Today, Needs you, the alert).
  const asked = today.toast.castAskedSuccess.replace("{{castName}}", "Cast 2").split(" about ")[0];
  await expect(toast().filter({ hasText: asked })).toBeVisible({ timeout: 15_000 });
  await expect(h1()).toHaveText(headline(4), { timeout: 15_000 });
  await expect(elisaCard).toHaveCount(0);
  const calm = page.getByTestId("waiting-date-card").filter({ hasText: today.waiting.badge }).filter({ hasText: title });
  await expect(calm).toBeVisible();
  // No actions on the calm card: only the explainer for its badge and "Open the date".
  await expect(calm.getByRole("button")).toHaveCount(2);

  // Leave a clean demo behind.
  await demoBar().getByRole("button", { name: demo.reset.button.replace("{{code}}", "EN"), exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: demo.reset.confirm, exact: true }).click();
  await expect(toast().filter({ hasText: "Demo reset" })).toBeVisible({ timeout: 30_000 });
});

test("13. every scene's spot is on its page, so no highlight points at nothing", async () => {
  for (let i = 1; i <= SEASON_HANDOVER.length; i++) {
    const anchor = scene(i).spot;
    if (!anchor) continue;
    await goToScene(i);
    await expect(page.locator(`[data-demo-anchor="${anchor}"]`).first()).toBeAttached({ timeout: 15_000 });
  }
});

test("14. a seeded date opens with a copied run of show", async () => {
  // Any date whose sheet copies its show's first sheet (the reset in step 10 reseeded them).
  const { data, error } = await adminClient()
    .from("run_of_show_sheets")
    .select("show_date_id")
    .eq("org_id", seed.orgId)
    .not("copied_from_sheet_id", "is", null)
    .limit(1)
    .single();
  if (error || !data) throw new Error(`no seeded run of show: ${error?.message}`);
  await page.goto(`/run-of-show/${(data as { show_date_id: string }).show_date_id}`);
  await expect(page.getByText("Opening scene").first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Finale and bows").first()).toBeVisible();
  const copiedPrefix = String(runOfShow.copy.copiedFrom).split("{{")[0].trim();
  await expect(page.getByText(copiedPrefix, { exact: false }).first()).toBeVisible();
});
