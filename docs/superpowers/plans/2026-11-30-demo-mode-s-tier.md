# Demo Mode S-tier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every scene of the sales demo opens on a screen that backs up what the rep says, and every cue makes a change a first-time viewer notices without help.

**Architecture:** The plumbing already works (two audits, 2026-11). This plan fixes what the prospect sees. Phase A repairs the seed, landing, navigation and honesty of the cue engine. Phase B is gated by visual approval: it moves the cue scenes onto the new `/today` Autopilot board, where the feed already turns `booking_audit_log` and `hire_orders` rows into "book" and "draft" events. Phase C adds the demo e2e spec that would have caught all of this.

**Tech Stack:** Postgres (plpgsql RPCs, pgTAP), Deno edge (`demo-ops`), React 18 + React Query v5, framer-motion, Playwright.

**Spec:** No separate spec. The requirements are the two audit reports from the 2026-11 session, summarized in "Findings" below. That summary is binding.

## Findings this plan must close

| # | Finding | Task |
|---|---|---|
| F1 | Rep lands on `/get-running` on first open (`HomeLanding.tsx`), and the seed leaves the board incomplete | A1, A2 |
| F2 | Seed is thin: 6 bookings over 24 dates, so fill rate reads 0% to 4% | A1 |
| F3 | Scene 4 (artist side) shows the "not linked" empty state: no seeded artist has `user_id` | A1 |
| F4 | `artist_accepts_offer`, `drop_notifications`, `issue_hire_order` change nothing on the scene's route | B2 to B4 |
| F5 | `run_clock_to_1700` reads as data loss (cards vanish) | B3 |
| F6 | Every cue toasts success even when it changed 0 rows | A3 |
| F7 | Clicking a scene in the rail or dropdown does not navigate or set the persona | A4 |
| F8 | Sim clock is decorative; `+10m`/`+1d` move only a label; 17:00 is stored UTC and shows 19:00 | A3, A6 |
| F9 | Seeded and cue notifications duplicate; cue rows are hardcoded German, one misspelled `Frist laeuft ab` | A3 |
| F10 | Run-of-show rail renders German inside an English app | A5 |
| F11 | Platform "Enter" does not switch the active org until a reload | A7 |
| F12 | Sandbox leaks raw enums (`partially_filled`, `soft_booked`) and `Untitled: draft` | A8 |
| F13 | No hint that a demo org's dates have gone stale; Reset dialog does not say it re-dates | A6 |
| F14 | No demo e2e spec | C1 |
| F15 | `/dashboard` became `/today` (Autopilot board); scene 1 and 7 say-lines describe the old KPI dashboard | B1 |

## Global Constraints

- Copy: no em or en dashes, no exclamation marks, no emoji. German is Du-form. `src/i18n/copyLint.test.ts` must cover every new string.
- New user-facing strings go through `t()`. Demo chrome strings go in a new `demo` namespace (`src/i18n/locales/{en,de}/demo.json`), key-parity enforced by `keyParity.test.ts`. Scene titles, say-lines and cue labels stay in `src/lib/demo/scenes.ts` as `Bilingual` records (copyLint already reads them).
- UI follows `docs/ui-conventions.md`: primitives from `src/components/ui` first, no raw values, status colour from `TONES`, numbers via `<Metric>`, ids via `<Token>`.
- Schema changes: new migration files only (`npx supabase migration new <name>`), never edit an existing one. Every `SECURITY DEFINER` function that revokes from public must `grant execute ... to service_role` in the same file, and its pgTAP test asserts `has_function_privilege('service_role', ..., 'execute')`.
- A function whose return type changes must be `drop function` then `create function` in the migration, then re-grant.
- Demo mode ships with **no changelog entry** (super-admin-only surface).
- Times shown to the rep are Europe/Berlin. Seeded deadlines are built as `((current_date + time 'HH:MI') at time zone 'Europe/Berlin')`.
- Every cue stays safe to click twice. A second click reports "already done", it never errors.
- Tests import the real module. Data access tested with `src/test/supabaseFake.ts`; edge with `makeFakeDeps`.

## Review Focus

1. **A demo org reopened weeks later without a Reset.** Expect: the demo bar warns and names the seed date; nothing crashes on past dates. Test in A6.
2. **Cues clicked out of order** (scene 5 before scene 3, or `issue_hire_order` before `fill_date`). Expect: an honest "nothing to do yet" toast that names the cue to run first, never a green success. Test in A3.
3. **Reset while the rep is on the artist persona.** Expect: the artist link is re-created by the new seed and `/availability` still renders dates. Test in A1 (pgTAP: link survives wipe+seed).
4. **The auto-draft trigger landing before or after the client refetch** (`fill_date`). Expect: the "draft" feed row appears either way, without a manual refresh. Test in B2 (realtime invalidation includes `['autopilot']`).
5. **Rep's browser language differs from the org's entitlement** (`language_packages` off, browser German). Expect: rail, toasts and seeded notifications all English. Test in A5.

---

## Phase A: plumbing and honesty (no design gate)

### Task A1: Rebuild the demo seed as a full, linked season

**Files:**
- Create: `supabase/migrations/<ts>_demo_seed_full_season.sql`
- Create: `supabase/tests/demo_seed_full_season.test.sql`

**Interfaces:**
- Produces: `public.seed_demo_org(p_org uuid, p_volume text, p_actor uuid)` (same signature, re-granted). New column `public.demo_state.seeded_on date not null default current_date`, written by the seed. The seeded artist named `'Lena Hoffmann'` has `user_id = p_actor` when `p_actor` is not null.

Seed targets (all dates relative to `current_date`):
- 6 shows, 24 dates over the next 70 days, as today.
- Per show: `main_cast_slots = 3`, `understudy_slots = 1`.
- 16 dates `fully_filled` (all slots confirmed), 5 `partially_filled`, 3 `open`. That is 67% filled, so Today and the sandbox headline read like a working season.
- Eligibility: `show_cast_eligibility` covers every (show, cast) pair; `cast_city_priority` covers every (cast, city) pair, so `computeBookingSetupStatus` reports ladder and eligibility done.
- One producer membership is not possible without a second auth user; instead the Get running landing is skipped for demo orgs in A2. Do not create auth users in the seed.
- Hire-order settings: letterhead, terms, default fee (already seeded) plus the countersign setting key the Get running model reads.
- Offer tiers: every non-full date gets a `show_date_offer_tiers` row for tier 1, so `fetchTierAttention` returns it.
- Cue staging, exactly one each:
  - `Yasmin Aydın` `suggested` on the soonest partially filled date (today+3), tier 1, expires today 23:00 Berlin. Target of `artist_accepts_offer`.
  - Two `soft_booked` holds on dates today+9 and today+25, `offer_expires_at` = today 17:00 Berlin. Targets of `run_clock_to_1700`.
  - One date (today+12) with 2 of 3 main confirmed and the understudy confirmed. Target of `fill_date`.
- Notifications: the seed inserts **none** of the cue messages (fixes the duplicate in F9). It may keep unrelated history rows.
- `Lena Hoffmann`: eligible for 4 future dates, holds one `suggested` offer and one blocked date, so scene 4 shows a hold, an offer and a blocked date (the say-line promises exactly these three).

- [ ] **Step 1: Write the failing pgTAP test** `demo_seed_full_season.test.sql` with these assertions on a fresh demo org seeded with a test actor:
  - `count(*) from show_dates` = 24; `fully_filled` = 16; `partially_filled` = 5; `open` = 3
  - every (show, cast) pair present in `show_cast_eligibility`
  - exactly 1 `suggested` booking whose artist is `Yasmin Aydın`
  - exactly 2 `soft_booked` with `offer_expires_at = (current_date + time '17:00') at time zone 'Europe/Berlin'`
  - `artists.user_id = actor` for `Lena Hoffmann`
  - `demo_state.seeded_on = current_date`
  - zero `notifications` with `type = 'demo_cue'`
  - after `wipe_demo_org` then `seed_demo_org` again, all of the above still hold (Review Focus 3)
  - `has_function_privilege('service_role', 'public.seed_demo_org(uuid,text,uuid)', 'execute')`
- [ ] **Step 2: Run** `npx supabase test db` and confirm the new file fails.
- [ ] **Step 3: Write the migration:** add `seeded_on`, then `create or replace function public.seed_demo_org` with the targets above, then revoke + grant to `service_role`. Check `wipe_demo_org` clears `artists.user_id` rows it deletes (it deletes artists, so the link goes with them).
- [ ] **Step 4: Run** `npx supabase test db`. Expected: PASS, and the existing demo pgTAP files still pass.
- [ ] **Step 5: Commit** `rebuild the demo seed as a full linked season`

### Task A2: Demo orgs skip the Get running landing

**Files:**
- Modify: `src/features/auth/HomeLanding.tsx`
- Modify: `src/components/layout/navItems.ts` (hide the Get running item and badge when the org is a demo)
- Test: `src/features/auth/HomeLanding.test.tsx`

**Interfaces:**
- Consumes: `useDemo().isDemoOrg` from `src/features/demo/DemoContext.tsx`. If `HomeLanding` mounts outside `DemoProvider`, read `currentOrg.is_demo` from `useAuth()` instead; pick whichever is already available and do not add a second source.

- [ ] **Step 1: Write the failing test** `lands a demo org admin on Today even when setup is incomplete`: render with an incomplete Get running model and a demo org; assert `<Navigate>` to `ROUTES.DASHBOARD`. Keep the existing non-demo test asserting `ROUTES.GET_RUNNING`.
- [ ] **Step 2: Run** `npx vitest run src/features/auth/HomeLanding.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement:** demo check runs before the `model === null` wait, so a demo org never waits on Get running reads.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `land demo orgs on today, not get running`

### Task A3: Cues report what they changed

**Files:**
- Create: `supabase/migrations/<ts>_demo_cue_results.sql`
- Create: `supabase/tests/demo_cue_results.test.sql`
- Modify: `supabase/functions/demo-ops/index.ts` (cue branch and `issueHireOrderCue`)
- Modify: `supabase/functions/demo-ops/index.test.ts`
- Modify: `src/data/demo.ts` (`runCue`), `src/data/demo.test.ts`
- Modify: `src/components/demo/RunOfShowRail.tsx` (toast), `RunOfShowRail.test.tsx`
- Modify: `src/lib/demo/scenes.ts` (add `CUE_PREREQ`)

**Interfaces:**
- Produces (SQL): `public.run_demo_cue(p_org uuid, p_cue text, p_actor uuid default null, p_lang text default 'en') returns jsonb` shaped `{"affected": int}`. The old 3-arg function is dropped.
- Produces (edge): request body gains `lang?: "en" | "de"` (default `"en"`, anything else rejected 400); cue response `{ ok: true, affected: number, reason?: "already_done" | "needs_prior_cue" }`. `issue_hire_order` maps `issued:false` to `affected: 0, reason: "needs_prior_cue"`.
- Produces (client): `runCue(client, { orgId, cueId, lang }): Promise<CueResult>` with `export interface CueResult { affected: number; reason?: "already_done" | "needs_prior_cue" }`. The rail passes the runtime language from A5.
- Produces: `export const CUE_PREREQ: Partial<Record<CueId, CueId>> = { issue_hire_order: "fill_date" }` in `scenes.ts`.

SQL changes inside `run_demo_cue`:
- Each branch captures `get diagnostics v_n = row_count` and returns `jsonb_build_object('affected', v_n)`.
- `run_clock_to_1700`: deadline comparison and `sim_now` both use `(current_date + time '17:00') at time zone 'Europe/Berlin'` (F8).
- `drop_notifications`: inserts three rows in `p_lang`. EN: `Offer accepted` / `Yasmin Aydın said yes.`, `Deadline today` / `Two offers lapse today at 17:00.`, `Contract ready` / `A hire order is ready to issue.` DE: `Angebot angenommen` / `Yasmin Aydın hat zugesagt.`, `Frist läuft ab` / `Zwei Angebote laufen heute um 17:00 ab.`, `Vertrag bereit` / `Ein Engagementvertrag wartet auf Ausstellung.` Returns affected = rows inserted (always 3 when `p_actor` set, so this cue is "replace", never "already done").

Toast rules in the rail (`useTranslation('demo')`):
- `affected > 0`: `toast.success(t('cue.done', { cue }))`
- `reason === 'needs_prior_cue'`: `toast.info(t('cue.needsPrior', { cue, prior }))` where `prior` is the label of `CUE_PREREQ[cueId]`
- otherwise `affected === 0`: `toast.info(t('cue.alreadyDone', { cue }))`
- Only the first case sets the rail checkmark.

- [ ] **Step 1: Write failing pgTAP** `demo_cue_results.test.sql`: first `artist_accepts_offer` returns `{"affected":1}`, second returns `{"affected":0}`; `run_clock_to_1700` returns 2 then 0; `demo_state.sim_now = (current_date + time '17:00') at time zone 'Europe/Berlin'`; `drop_notifications` twice with `p_lang => 'en'` leaves exactly 3 `demo_cue` rows, one titled `Deadline today`; with `p_lang => 'de'` one is titled `Frist läuft ab`; service_role execute grant on the 4-arg signature.
- [ ] **Step 2: Write failing Deno test** `cue returns affected count from the rpc` and `issue_hire_order without a draft returns needs_prior_cue`.
- [ ] **Step 3: Write failing vitest** in `demo.test.ts`: `runCue resolves the affected count`; in `RunOfShowRail.test.tsx`: `shows an info toast and no checkmark when a cue changed nothing`, `names the prior cue when issue_hire_order runs first`.
- [ ] **Step 4: Run** `npx supabase test db`, `deno test --allow-all --node-modules-dir=none supabase/functions/demo-ops/`, `npx vitest run src/data/demo.test.ts src/components/demo`. Expected: the new tests FAIL.
- [ ] **Step 5: Implement** the migration (drop, create, revoke, grant), edge pass-through, `CueResult`, toast rules, `demo` namespace keys `cue.done`, `cue.alreadyDone`, `cue.needsPrior` in EN and DE.
- [ ] **Step 6: Run** the three suites plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 7: Commit** `make demo cues report what they changed`

### Task A4: Choosing a scene takes you there

**Files:**
- Modify: `src/features/demo/DemoContext.tsx` (`goToScene`)
- Modify: `src/components/demo/RunOfShowRail.tsx` (Next scene button reuses `goToScene`)
- Test: `src/features/demo/DemoContext.test.tsx`

**Interfaces:**
- Produces: `goToScene(id: string): void` now writes `current_scene_id`, calls `setRole(scene.persona === 'admin' ? null : scene.persona)` and `navigate(scene.route)`. The persona mapping matches what the Next scene button does today; move that logic here and delete the copy in the rail.

- [ ] **Step 1: Write failing test** `goToScene navigates to the scene route and applies its persona` (scene `artists-side` → path `ROUTES.AVAILABILITY`, view-as role `artist`), and `jumping backwards navigates too`.
- [ ] **Step 2: Run** `npx vitest run src/features/demo`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/features/demo src/components/demo`. Expected: PASS.
- [ ] **Step 5: Commit** `navigate when the rep picks a demo scene`

### Task A5: Demo chrome follows the app's language

**Files:**
- Modify: `src/components/demo/RunOfShowRail.tsx`, `src/components/demo/SceneSelect.tsx`
- Test: `src/components/demo/RunOfShowRail.test.tsx`

**Interfaces:**
- Language source becomes `useTranslation().i18n.resolvedLanguage` narrowed to `Lang` (fallback `'en'`), the same runtime `AppLayout` resets to English when `language_packages` is off. `useLanguage()` is no longer read in demo components.

- [ ] **Step 1: Write failing test** `renders English scene titles when the runtime is English even if the stored preference is German` (Review Focus 5).
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/components/demo`. Expected: PASS.
- [ ] **Step 5: Commit** `render demo chrome in the app runtime language`

### Task A6: Stale demo warning, honest Reset copy, retire the fake clock buttons

**Files:**
- Modify: `src/data/demo.ts` (`DemoStateRow` gains `seeded_on: string`)
- Create: `src/lib/demo/staleness.ts`, `src/lib/demo/staleness.test.ts`
- Modify: `src/components/demo/DemoBar.tsx`, `DemoBar.test.tsx`
- Modify: `src/features/demo/DemoContext.tsx` (drop `advanceClock`, `isAdvancing`)

**Interfaces:**
- Consumes: `demo_state.seeded_on` from A1.
- Produces: `export function demoStaleDays(seededOn: string, today: Date): number` (whole Berlin calendar days, never negative) and `export const DEMO_STALE_AFTER_DAYS = 2`.

Decisions:
- The `+10m` / `+1d` buttons are removed (F8). Nothing reads `sim_now` except the chip, and wiring every deadline in the app to a fake clock is out of scope. The chip stays and shows `sim_now` in Berlin time only after `run_clock_to_1700`; otherwise it is hidden.
- When `demoStaleDays > DEMO_STALE_AFTER_DAYS`, the bar shows a warning `Alert` with `t('stale.message', { date })` ("Demo dates start {{date}}. Reset to move them to today.") and a Reset button that opens the existing confirm dialog.
- Reset dialog body becomes `t('reset.body')`: "This wipes the demo data and seeds a fresh season starting today. Your place in the script and your sandbox links are kept." (match what `reset` without `reset_state` actually keeps; read `demo-ops` line ~173 and state it exactly).

- [ ] **Step 1: Write failing tests:** `demoStaleDays` returns 0 on the seed day, 3 three days later, 0 for a future `seededOn`; `DemoBar shows the stale warning when the seed is 3 days old`; `DemoBar has no advance clock buttons`; `Reset dialog says dates move to today` (Review Focus 1).
- [ ] **Step 2: Run** `npx vitest run src/lib/demo src/components/demo`. Expected: FAIL.
- [ ] **Step 3: Implement**, with `demo` namespace keys `stale.message`, `stale.reset`, `reset.title`, `reset.body`, `reset.confirm` in EN and DE.
- [ ] **Step 4: Run** the suites plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `warn when demo dates are stale and say reset re-dates them`

### Task A7: Platform Enter switches the org before navigating

**Files:**
- Modify: `src/components/platform/OrganizationsTab.tsx:72`
- Possibly modify: `src/features/auth/AuthContext.tsx` (`switchOrg`)
- Test: `src/components/platform/OrganizationsTab.test.tsx` (create if absent)

**Interfaces:**
- Produces: `switchOrg(orgId: string): Promise<void>` that resolves once `currentOrg.id === orgId`. If it is already async, `enter` awaits it; if it is sync state, find why `/today` renders the old org (likely the route mounts before the context updates and caches queries under the old org id) and fix at that cause.

- [ ] **Step 1: Write failing test** `Enter shows the chosen org on Today without a reload`: click Enter on org B while on org A, assert `currentOrg.id === B` before navigation happens (spy on `navigate`, assert call order).
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the root-cause fix.
- [ ] **Step 4: Run** `npx vitest run src/components/platform src/features/auth`. Expected: PASS.
- [ ] **Step 5: Commit** `switch the active org before entering it from the platform console`

### Task A8: Sandbox speaks plain language

**Files:**
- Modify: `src/pages/SandboxViewerPage.tsx:166,186-201`
- Modify: `supabase/functions/sandbox-view/index.ts` (hire order rows carry `order_no` and show title)
- Tests: `src/pages/SandboxViewerPage.test.tsx`, `supabase/functions/sandbox-view/index.test.ts`

**Interfaces:**
- Status labels come from the existing app labels for `show_date_status` and `booking_status` (find the map the Shows & Bookings page uses, or `TERMS` in `src/i18n/terms.ts`); do not add a third map. Badge tone from `TONES`.
- Hire order rows render `<Token>{order_no}</Token>` plus show title plus status label. Never the word "Untitled".
- Two dates showing `partially_filled` with `Filled 0/3` was a seed artifact; after A1 it cannot occur, but assert it in the test.

- [ ] **Step 1: Write failing tests:** page renders "Partly cast" (or the existing label) and never the string `partially_filled`; never `Untitled`; edge snapshot includes `order_no`.
- [ ] **Step 2: Run** `npx vitest run src/pages/SandboxViewerPage.test.tsx` and the Deno test. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both. Expected: PASS.
- [ ] **Step 5: Commit** `show plain status labels on the sandbox page`

---

## Phase B: the cue moments on /today (design gate)

### Task B0: Mockups, then approval. No code before a yes.

Build one artifact with before and after frames for each cue, on the real `/today` layout (`TodayHeader`, `AtRiskDateCard`, `DoneForYouFeed`). Proposed direction, for the owner to accept or change:

| Cue | Scene route | What the prospect sees |
|---|---|---|
| `artist_accepts_offer` | `/today` | A new "book" row slides into the Done for you feed with a 3 second accent highlight: "Yasmin Aydın said yes to Hamlet, 3 Dec". The at-risk card for that date drops from "2 places empty" to "1". Headline count updates. |
| `run_clock_to_1700` | `/today` | Both hold cards switch to a lapsed state (red `StatusPill` "Lapsed at 17:00", countdown struck through) for 4 seconds, then collapse; a summary line stays: "2 holds lapsed at 17:00. Ask the next cast?" with the existing open-tier action. The sim chip in the bar reads 17:00. |
| `drop_notifications` | `/today` | The bell popover opens itself, the three new rows highlighted. |
| `fill_date` | `/today` | Feed gains a "book" row for the filled date, then a "draft" row ("2 contracts drafted for Faust") when the trigger lands. |
| `issue_hire_order` | `/today` | Toast with "Open PDF" action opens the issued PDF preview; the demo bar Outbox button shows an unread count badge. |

Scene routes and persona after B1: 1 `/today` admin, 2 `/shows-bookings` producer, 3 `/today` producer, 4 `/availability` artist, 5 `/today` producer, 6 `/settings` booking flow pane admin, 7 `/today` admin.

- [x] **Step 1:** Build the artifact (frames are static HTML using the real tokens; no app code). Published: https://claude.ai/artifact/KAdaBFgqeKNisZFvGf3mZX
- [x] **Step 2:** Owner reviews. Record the decisions in this file under "B0 decisions" and adjust B1 to B4 before starting them.

#### B0 decisions (owner approved all four, 2026-11-30)

Found while drawing the frames, and now binding:
- When the two holds lapse, Today turns their dates into at-risk cards on its own (tier fill drops below required). So `run_clock_to_1700` needs no "lapsed then collapse" effect. The moment is: two new at-risk cards arrive, the headline count rises, the bar's clock chip reads 17:00.
- `fill_date` inserts bookings already `confirmed`, and the Today feed's "book" rows need `old_status = 'suggested'` in `booking_audit_log`. So today the prospect would see the drafts row but never the artist.

Decisions:
1. **Lapsed-hold line on Today: yes, as a real feature.** An at-risk card whose date lost a hold with `cancellation_reason = 'Offer expired'` since `previousBusinessDay(now)` shows `t('today:atRisk.lapsed', { time, names })` ("Hold lapsed at {{time}}. {{names}} did not confirm."). Owned by B3.
2. **Notifications cue: keep it, and the bell opens by itself** in demo orgs only. Owned by B4 (unchanged).
3. **Fill goes through a yes.** `fill_date` inserts each new booking as `suggested`, then updates it to `confirmed` in the same function, so the audit trigger records `suggested -> confirmed` and the feed shows "Booked Anna Weber onto Faust". Owned by new Task B5.
1b. **Revised by the owner 2026-12-01 after the final review.** Accepted holds (`soft_booked`) never expire in the real product. Only unanswered offers (`suggested`) are cancelled by the hourly sweep (`expire_soft_bookings`, reason `offer_expired`). So scene 3 now stages two unanswered offers rather than two holds, and the cue lapses them exactly like the sweep does. The Today line becomes "Offer lapsed at 17:00. <names> did not answer.", which is now a real feature for every customer.
4. **Arrival highlight everywhere.** Slide in, a 3 second accent wash, and a "Just now" label on any new Today feed row or at-risk card, for every user, not only demos. Respects `prefers-reduced-motion`. Owned by B3.

### Task B1: Re-script the season for /today

**Files:** `src/lib/demo/scenes.ts`, `src/lib/demo/scenes.test.ts`

- [ ] **Step 1: Write failing test** `every cue scene routes to a page where its cue is visible`: assert scenes `holds-expire` and `hire-order` route to `ROUTES.DASHBOARD`; `your-rules` routes to the booking flow settings pane path.
- [ ] **Step 2: Run** `npx vitest run src/lib/demo`. Expected: FAIL.
- [ ] **Step 3: Implement** routes and rewrite every `say` line EN and DE so each sentence describes something on screen after B0. Scene 1 talks about the Today board ("this is your morning: what needs you, and what the system already did"), not a fill rate. Scene 7 keeps the sandbox handover.
- [ ] **Step 4: Run** `npx vitest run src/lib/demo src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `rewrite the demo script for the today board`

### Task B2: Today refreshes itself when cues and triggers land

**Files:** `src/features/auth/realtimeInvalidations.ts`, its test.

- [ ] **Step 1: Write failing test** `bookings, booking_audit_log, hire_orders and show_dates changes refresh the Today board`: each entry's `keys` includes `['autopilot']` (Review Focus 4).
- [ ] **Step 2: Run, implement, run.** Expected: PASS.
- [ ] **Step 3: Commit** `refresh today when bookings or hire orders change`

### Task A9: Seed history that makes Today tell the story (added 2026-11-30 after a live look)

A live look at `/today` on the A1 seed (report: `.superpowers/sdd/2026-11-30-demo-mode-s-tier/live-look-today.md`) showed "8 things need a human". The cause: seeded confirmed bookings carry no `offer_tier`. `computeTierAttention` (`src/lib/bookingCockpit.ts`) counts only bookings in the open tier, so every part-filled date reads as nearly empty. The 17:00 lapse added no new cards because the hold dates were already at risk. The fill target stayed "at risk" after it was fully filled.

**Files:** new migration `<ts>_demo_seed_story_counts.sql` (`create or replace` `seed_demo_org`, re-grant), `supabase/tests/demo_seed_full_season.test.sql`, `supabase/tests/demo_cues.sql`.

Target, as counted by `computeTierAttention` (filled = pending + accepted in the open tier, required = main + understudy slots):
- Every seeded booking on a date that has an offer-tier row carries `offer_tier = 1`, confirmed history included.
- **At risk before any cue: exactly 3 dates.** These are Yasmin's date (today+3), Lena's offer date (today+30) and the fill target (today+12, 3 of 4 filled).
- **Filling on its own:** every other non-full date has enough `suggested` tier-1 offers (distinct artists, never Lena, `offered_at` = yesterday 19:00 Berlin, `offer_expires_at` = today+2 23:00 Berlin) that pending + accepted ≥ required. This includes the two hold dates (today+9 and today+25) and the three formerly "open" dates (rename the role; they now have offers out, not zero bookings).
- **After `run_clock_to_1700`** the two holds lapse, so those two dates fall below required and become at-risk cards. That makes 5 at-risk dates.
- **After `fill_date`** the target reaches 4 of 4 and leaves the at-risk list.
- The 17:00 holds stay the only `soft_booked` rows that expire at or before today 17:00 Berlin. `cue_targets` are unchanged.

- [ ] **Step 1: Write failing pgTAP.**
  - A helper query mirrors the at-risk rule in SQL (per date with an open tier: count of suggested + soft_booked + confirmed with offer_tier = that tier, compared with main_cast_slots + understudy_slots).
  - Assert exactly 3 at-risk dates after seeding, and they are the three named ones.
  - Assert 5 after `run_clock_to_1700`, including both hold dates.
  - Assert the fill target is not at risk after `fill_date`.
  - Assert every seeded booking on a tiered date has `offer_tier` set.
- [ ] **Step 2: Run** `npx supabase test db`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration.
- [ ] **Step 4: Run** `npx supabase test db`. Expected: PASS. Existing demo pgTAP counts may need updating; keep each assertion's intent.
- [ ] **Step 5: Commit** `seed demo history so today shows the intended story`.

### Task B3: Highlight new feed rows and show lapsed holds

**Files:** `src/components/today/DoneForYouFeed.tsx`, `src/components/today/AtRiskDateCard.tsx`, their tests; any lapsed-state input added to `src/lib/autopilot/today.ts` with a test in `today.test.ts`.

Behaviour per B0 decisions 1 and 4:
- `useJustArrived(ids: string[], ms = 3000): Set<string>` in `src/hooks/useJustArrived.ts`: ids not present on the previous render are returned for `ms`; on the very first render nothing is "just arrived". Used by `DoneForYouFeed` (row ids) and `TodayPage` (at-risk `showDateId`s).
- Arrived elements get a slide-in plus accent wash (a keyframe in `src/index.css` using existing accent tokens, disabled under `prefers-reduced-motion` except the wash) and a "Just now" `<StatusPill>` from `t('today:feed.justNow')` that stays until the next refetch replaces the row set.
- Lapsed line: `AtRiskDate` gains `lapsedHolds: { names: string[]; at: string } | null`. `fetchAtRiskDateFacts` (or a sibling in `src/data/autopilot.ts`) reads bookings on the at-risk dates with `status = 'cancelled'`, `cancellation_reason = 'Offer expired'`, `cancelled_at >= since`, and `computeToday` maps them. `at` is formatted Europe/Berlin `HH:mm`. `AtRiskDateCard` renders `t('atRisk.lapsed', { time, names })` under the title, in the risk tone.
- New i18n keys in `today` (EN and DE, Du-form): `feed.justNow`, `atRisk.lapsed`.
- Feed copy follows booking status, not only the flow setting (live-look finding). In Classic flow (`producerConfirmation` true), a "book" row whose bookings are all `confirmed` uses the `feed.book` copy ("Booked X onto ..."), not `feed.bookHold` ("said yes ... Book them"). This is a real product fix: a producer who confirms directly saw "Book them" for people already booked. `FeedRow` gains `allConfirmed: boolean`, set in `fetchAutopilotFeed` from the audit rows' `new_status`. The header's "said yes overnight and waiting on you" count must also count only `soft_booked` acceptances. Read `computeToday` to see how `bookedOvernight` is derived, and fix it there if it counts confirmed ones as waiting.

- [ ] **Step 1: Write failing tests:** `useJustArrived` (nothing on first render; new id returned; cleared after `ms` with fake timers); `computeToday maps lapsed holds onto the at-risk date`; `AtRiskDateCard shows the lapsed line`; `DoneForYouFeed marks a new row as just now`.
- [ ] **Step 2: Run** `npx vitest run src/components/today src/lib/autopilot src/hooks src/data/autopilot.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `highlight new today rows and show lapsed holds`.

### Task B5: The fill cue goes through a yes

**Files:** new migration `<ts>_demo_fill_via_accept.sql`, `supabase/tests/demo_cues.sql`.

- Produces: `run_demo_cue` `fill_date` branch inserts each new booking with `status = 'suggested'` and the same tier as the date's open tier, then `update ... set status = 'confirmed', confirmed_at = now()` on exactly those ids. Return shape and `affected` count unchanged (bookings confirmed). Same 4-arg signature; `create or replace`, re-grant to `service_role`.

- [ ] **Step 1: Write failing pgTAP:** after `fill_date`, `booking_audit_log` holds one `suggested -> confirmed` row per inserted booking; the target date is `fully_filled`; second click still `{"affected":0}`.
- [ ] **Step 2: Run** `npx supabase test db`. Expected: FAIL.
- [ ] **Step 3: Implement** the migration.
- [ ] **Step 4: Run** `npx supabase test db`. Expected: PASS.
- [ ] **Step 5: Commit** `make the demo fill cue go through an accepted offer`.

### Task B4: Notifications and outbox make themselves seen

**Files:** `src/components/layout/AppLayout.tsx` (bell open state), `src/components/demo/DemoBar.tsx`, `src/components/demo/DemoOutbox.tsx`, `src/hooks/useDemo.ts`, tests.

- Produces: `useCapturedSends` always enabled in a demo org; `DemoBar` shows `<CountChip>` of sends newer than the last time the outbox opened (kept in `sessionStorage`, wrapped in try/catch). Outbox rows open the captured `preview_html` in a dialog.
- `drop_notifications` success opens the bell popover through a small event the rail emits and `AppLayout` listens for (`window.dispatchEvent(new CustomEvent('demo:open-notifications'))`), only when `isDemoOrg`.

- [ ] Steps: failing tests (`outbox count shows 1 after a send arrives`, `outbox row opens its preview`, `bell opens on the demo event in a demo org and ignores it otherwise`); implement; run `npx vitest run src/components/demo src/components/layout`; commit `surface demo notifications and outbox sends`.

---

## Phase C: the gate

### Task C1: Demo e2e walks the whole script

**Files:**
- Create: `e2e/demo-mode.spec.ts`
- Create: `e2e/helpers/demo.ts`

**Interfaces:**
- `createSeededDemoOrg(): Promise<{ orgId: string; adminEmail: string }>` in `e2e/helpers/demo.ts`, built on `adminClient()` from `e2e/helpers/supabase.ts`: create org, set `is_demo`, enable `hire_orders`, add the e2e admin as member, call `seed_demo_org` with that user as actor.

Spec, serial, one test per scene, each asserting the route and one visible fact:
1. Login lands on `/today`, headline visible, no Get running heading.
2. Scene 2 shows Hamlet dates.
3. `artist_accepts_offer` → feed row containing "Yasmin Aydın"; second click → info toast, no new row.
4. Scene 4 as artist → `/availability` shows at least one date and no "needs to link" copy.
5. `issue_hire_order` before `fill_date` → toast names "Fill the date". Then `fill_date` → "draft" feed row within 10s without reload; `issue_hire_order` → outbox count 1.
6. Settings scene shows the response window field.
7. Sandbox link opens in a new context with no login; page has no `partially_filled` or `Untitled`.
Plus: rail scene click on scene 4 navigates; Reset returns to scene 1 data with Yasmin `suggested` again.

- [ ] **Step 1:** Write the spec and helper.
- [ ] **Step 2: Run** `npx playwright test --config=e2e/playwright.config.ts e2e/demo-mode.spec.ts --retries=0` three times in fresh processes. Expected: PASS all three.
- [ ] **Step 3: Run** the full gate `npm run verify:full`. Expected: PASS.
- [ ] **Step 4: Commit** `add an end to end walk of the demo script`

### Task C2: Docs

- Update the demo bullets in `CLAUDE.md` (demo-ops cue response shape, `seeded_on`) and the demo memory note.
- No changelog. No system map change (no new trigger or cron).
- Commit `document demo cue results and staleness`.

## Execution order and parallelism

A1 first (A2, A3, A6, A8 and C1 read its seed). Then A2 to A8 are independent of each other except that A3 and A6 both touch `DemoBar`/`RunOfShowRail` tests; run those two in sequence. B0 can run in parallel with all of Phase A. B1 to B5 wait for B0 approval (given 2026-11-30). B5 before C1, since C1 asserts the "book" row for the fill cue. C1 last.
