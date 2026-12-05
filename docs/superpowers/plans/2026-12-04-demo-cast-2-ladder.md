# Demo Cast 2 Ladder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The demo seed has a second cast at priority 2 with four free artists, so after the 17:00 cue the presenter can click "Open it up to Cast 2" on an at-risk card and show the ask ladder.

**Architecture:** One new migration re-creates `seed_demo_org` (verbatim copy of the newest definition plus the Cast 2 lines) and bumps `sample_seed_version()` to 2. One sentence is added to scene 3's Say line. The existing at-risk card and `open-offer-tier` do the rest.

**Tech Stack:** Postgres (PL/pgSQL), pgTAP, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-demo-cast-2-ladder-design.md`

## Global Constraints

- Create the migration with `npx supabase migration new demo_seed_cast_2` (do not hand-name it); never edit existing migrations; never apply to production by hand.
- The new `seed_demo_org` is a verbatim copy of the definition in `supabase/migrations/20261203120100_sample_reseed.sql` (lines 93 to 425) except for the changes in Task 1. Keep its `revoke`/`grant` lines (service_role only).
- Seed promises that must not move: 24 dates, 16 `fully_filled`, tier 1 rows on 8 dates, Today at-risk count 3 after seeding, 5 after `run_clock_to_1700`, 4 after `fill_date`, all `cue_targets` keys, names identical in EN and DE.
- New names (same in EN and DE): cast `Cast 2` (description `Demo second cast.`); artists `Clara Wendt`, `Felix Ortmann`, `Ida Brenner`, `Noah Petersen`, emails `artist-c2-1@demo.invalid` to `artist-c2-4@demo.invalid`, status `active`.
- Copy: no em or en dashes, Du form in German, no exclamation marks.
- No changelog entry. No system map change (no automation change).

## Review Focus

1. **Tier 1 top-ups pick Cast 2 artists.** Expected: no Cast 2 artist has any booking after seeding. Pinned in Task 1's "Cast 2 artists have no bookings" assertion.
2. **Show-scoped ladder hides Cast 2.** Expected: Cast 2 at priority 2 in `show_cast_eligibility` for every (show, city). Pinned in Task 1's eligibility count assertion.
3. **Small volume.** Expected: Cast 2 and its 4 artists exist in `small` too. Pinned in Task 1's small-volume assertions.
4. **Shared samples keep the old roster.** Expected: the version bump reseeds them. Pinned by updating `sample_reseed.test.sql` (version 2, 20 artists).
5. **The click changes the headline.** Opening Cast 2 on Elisa's date adds 4 pending offers, so the date is no longer at risk and the Today count drops by one (5 → 4 after the 17:00 cue; the fill cue then leaves 3, not 4). This is correct product behaviour; the seed promises are about the state before any click. Pinned in Task 3's new last test, which runs after the existing walk so tests 4 to 10 keep their numbers.

---

### Task 1: Seed Cast 2 (migration and pgTAP)

**Files:**
- Create: `supabase/migrations/<generated>_demo_seed_cast_2.sql`
- Create: `supabase/tests/demo_seed_cast_2.test.sql`
- Modify: `supabase/tests/sample_reseed.test.sql:28` (version `1` → `2`), `:40` and `:57` (`16` → `20` artists, messages to match)

**Interfaces:**
- Produces: `seed_demo_org(uuid, text, uuid, text)` with an unchanged signature; `sample_seed_version()` returns `2`.

- [ ] **Step 1: Write the failing pgTAP test** `demo_seed_cast_2.test.sql`, set up like `demo_seed_full_season.test.sql` (demo org, actor, admin membership, `hire_orders` on), seeding `full` into one org and `small` into a second. Assertions, for the full org unless noted:
  - `select is((select count(*)::int from casts where org_id = :full), 2, 'two casts')`
  - Cast 2 exists by name with description `Demo second cast.`
  - `cast_city_priority` rows for Cast 2: 4, all with `priority = 2`
  - `show_cast_eligibility` rows for Cast 2: 6 shows × 4 cities = 24, all `priority = 2`
  - Ensemble rows unchanged: 4 city rows and 24 eligibility rows, all `priority = 1`
  - Cast 2 members: exactly the 4 named artists, and none of them is in Ensemble
  - Cast 2 artists have no bookings: `select is((select count(*)::int from bookings b join cast_members cm on cm.artist_id = b.artist_id join casts c on c.id = cm.cast_id where c.name = 'Cast 2' and b.org_id = :full), 0, ...)`
  - Unchanged season: 24 `show_dates`, 16 `fully_filled`, 8 `show_date_offer_tiers` rows all `tier = 1`
  - Small org: 2 casts, Cast 2 has 4 members, 12 Cast 2 eligibility rows (3 shows × 4 cities)
  - `sample_seed_version()` is 2
- [ ] **Step 2: Update** `sample_reseed.test.sql` as listed under Files.
- [ ] **Step 3: Run** `npm run local:up` then `npx supabase test db`. Expected: the new test and `sample_reseed` FAIL; everything else passes.
- [ ] **Step 4: Create the migration** with `npx supabase migration new demo_seed_cast_2`. Content: the verbatim `seed_demo_org` copy, with these changes:
  - declare `v_cast2_id uuid;`, `v_cast2_ids uuid[] := array[]::uuid[];`
  - after the Ensemble cast and its city priorities: insert `Cast 2` into `v_cast2_id` and 4 `cast_city_priority` rows at priority 2
  - after the existing artist loop: insert the 4 Cast 2 artists (`cast_role` `Performer`), collect ids in `v_cast2_ids`, add each to `cast_members` for `v_cast2_id` only. Do not add them to `v_artist_ids`.
  - in the show loop, beside the Ensemble eligibility insert: the same insert for `v_cast2_id` at priority 2
  - in the top-up `select`: add `and a.id <> all (v_cast2_ids)`
  - a header comment naming this change and pointing at the spec
  - `create or replace function public.sample_seed_version() ... $$ select 2 $$;` with the existing grant repeated
- [ ] **Step 5: Run** `npm run local:reset` then `npx supabase test db`. Expected: all pgTAP PASS.
- [ ] **Step 6: Run** `node scripts/check-migrations.mjs`. Expected: passes.
- [ ] **Step 7: Commit** `git commit -m "seed a second demo cast at priority 2"`

---

### Task 2: Scene 3 talk track

**Files:**
- Modify: `src/lib/demo/scenes.ts` (scene `holds-expire`, `say`)
- Test: `src/lib/demo/scenes.test.ts`

- [ ] **Step 1: Write the failing test** `scene 3 mentions the ladder`: `expect(SEASON_HANDOVER.find((s) => s.id === "holds-expire")!.say.en).toContain("one click opens these dates up to Cast 2.")` and `.say.de` contains `"Ein Klick holt Cast 2 mit dazu."`.
- [ ] **Step 2: Run** `npx vitest run src/lib/demo/scenes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Append** to the Say lines, after the existing last sentence:
  - en: ` And the ladder knows who is next: one click opens these dates up to Cast 2.`
  - de: ` Und die Leiter weiß, wer als Nächstes dran ist: Ein Klick holt Cast 2 mit dazu.`
- [ ] **Step 4: Run** `npx vitest run src/lib/demo src/i18n`. Expected: PASS (includes `copyLint`).
- [ ] **Step 5: Commit** `git commit -m "mention the cast 2 ladder in demo scene 3"`

---

### Task 3: End-to-end proof and full gate

**Files:**
- Modify: `e2e/demo-mode.spec.ts` (new last test)

- [ ] **Step 1: Add test 12 "scene 3: the ladder opens Cast 2 after 17:00"** at the end of the serial file. Start from a reset (reuse test 10's reset helper) and go to Today as the producer persona; run `run_clock_to_1700`; expect `h1()` reads `headline(5)`. The card containing `lapsedLine("Elisa Brandt")` shows `today.atRisk.openCastTitle` with `{{castName}}` → `Cast 2`. Click it on that card. Expect (timeout 15 s) the `castAskedSuccess` toast for Cast 2, Elisa's card no longer shows the Cast 2 option, and `h1()` still reads `headline(5)` (at risk is per tier; see the spec note). End with a reset so the file leaves a clean demo.
- [ ] **Step 2: Run** `npx playwright test --config=e2e/playwright.config.ts e2e/demo-mode.spec.ts --retries=0`. Expected: all tests pass, including the unchanged tests 4 (headline 5), 7 (fill cue → headline 4) and 10 (reset → 3).
- [ ] **Step 3: Run** `npm run verify:fast`. Expected: green.
- [ ] **Step 4: Commit** `git commit -m "check the cast 2 ask end to end"`
