# Time Zones Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hard-wired Europe/Berlin clock with a workspace time zone, an optional per-city zone for touring, and a personal zone per person.

**Architecture:** Three IANA zone columns (`organizations.time_zone`, `cities.time_zone`, `profiles.time_zone`) and one rule. Venue things (show times, which day is "today", the run of show clock, live calling, share link expiry, daily send hours) use the date's zone: the city's zone, else the workspace zone. Personal things (answer by, chat, notifications) use the person's zone, else their device zone. One pure helper module (`src/lib/timeZones.ts`) is mirrored to the edge runtime; SQL gets `show_date_time_zone()` and `org_time_zone()`.

**Tech Stack:** Postgres (pgTAP), React 18 + react-query, Deno edge functions, `Intl` (no new dependency).

**Spec:** Claude Doc https://claude.ai/artifact/NSdoyYK9obxXMzmcuPkv7y, approved design (screenshots of the real screens) https://claude.ai/artifact/QxysaP6JJLRui1Rpsyz1Wv. The design branch (`design/time-zones`, bundle in project files `time-zones/design-branch.bundle`) holds the approved UI code: `TimeZonePicker`, the city clock button, the org confirm dialog, the date sheet chip and the live bar label. Port it; do not redesign.

## Global Constraints

- Approved 2026-12-17: daily send hours (offer and confirmation digest) follow the **workspace** zone, not each recipient's. Copy: "Daily send hour 19:00, Berlin time (the workspace time zone)".
- Default zone for every existing and new org: `Europe/Berlin`. Existing behaviour must not change for an org that never touches the setting.
- `show_dates.date` and `session_1..3` stay zone-less wall clock. Changing a zone never rewrites stored times.
- Setting keys `offer_digest_hour_berlin` / `confirmation_digest_hour_berlin` keep their names (stored data); they now mean "hour in the workspace zone". Comment it where they are defined.
- Migrations sort after `20261217010000`. Never edit a merged migration.
- Copy: EN + DE (Du), no dashes, no exclamation marks; times are `<Metric>`, never mono; zone offsets render as `GMT+1`.
- Every new UI string through `t()`; new domain terms in `src/i18n/terms.ts` if any ("time zone" / "Zeitzone").
- Help (`src/lib/help/items.ts`) and the 2.0.0 changelog block get bullets in the same PR (Stefan folded phase 2 into 2.0.0; do the same).
- Trust facts: `profiles.time_zone` is personal data; add it to `export_my_data` and the privacy doc data list in Part 3.

## Review Focus

1. **Day rollover:** a 23:30 London show seen from Berlin is 00:30 the next day; the "your time" chip names the weekday. Test in `convertWallClock`.
2. **DST gaps:** a session at 02:30 on the spring-forward day in the venue zone must not throw; resolve forward (03:30) like Postgres does. Test in `wallClockToInstant`.
3. **Unknown zone string** (old browser, typo through the API): rejected by the DB trigger with `invalid_time_zone`; the app falls back to the workspace zone when `Intl` cannot resolve a stored value. Tests in pgTAP and `timeZones.test.ts`.
4. **Org zone change while a show is live:** the running live state keeps its stored instants; only labels move. pgTAP: change org zone mid-run, `run_of_show_live_state` unchanged.
5. **Digest hour across DST:** 19:00 Berlin is 18:00Z in winter and 17:00Z in summer; the cron must match the local hour, once per local day. Deno test with two `now` values.

---

## Part 1: Zones in the schema, helpers, workspace and city settings, daily sends

### Task 1: Migration `20261217100000_time_zones.sql`

**Files:**
- Create: `supabase/migrations/20261217100000_time_zones.sql`
- Test: `supabase/tests/time_zones.test.sql`

**Interfaces:**
- Produces: columns `organizations.time_zone text not null default 'Europe/Berlin'`, `cities.time_zone text null`, `profiles.time_zone text null`, `profiles.detected_time_zone text null`; functions `public.is_time_zone(p text) returns boolean` (stable, `exists (select 1 from pg_timezone_names where name = p)`), `public.org_time_zone(p_org uuid) returns text`, `public.show_date_time_zone(p_show_date uuid) returns text` (= `coalesce(city.time_zone, org.time_zone, 'Europe/Berlin')`), `public.set_org_time_zone(p_org uuid, p_zone text) returns void` (security definer, `has_org_role(auth.uid(), p_org, 'admin')`, writes a settings audit row with key `time_zone`).
- Validation is a BEFORE INSERT/UPDATE trigger per table (a CHECK cannot call a stable function), raising `invalid_time_zone` (errcode `22023`). Null passes for cities and profiles.
- City zone is written by the existing cities UPDATE policy (already capability-gated); profile zones by the existing self-update policy.

- [ ] **Step 1: pgTAP tests** `time_zones.test.sql`: new org gets `Europe/Berlin`; `show_date_time_zone` returns city zone when set, org zone when city zone null, org zone when date has no city; `update cities set time_zone = 'Mars/Base'` throws `invalid_time_zone`; producer calling `set_org_time_zone` throws `42501`; admin call succeeds and leaves `show_dates.session_1` unchanged; anon cannot execute `set_org_time_zone`.
- [ ] **Step 2:** Run `supabase test db` (or the pgTAP-without-Docker recipe in project memory). Expected: FAIL, functions missing.
- [ ] **Step 3:** Write the migration (columns, triggers, functions, grants: execute to `authenticated` only, revoke from `public, anon`; `zz_sample_readonly_guard` already covers these tables).
- [ ] **Step 4:** Tests pass. Regenerate `src/integrations/supabase/types.ts` from the local stack, `npm run sync:mirrors`.
- [ ] **Step 5:** Commit `add time zone columns and helpers`.

### Task 2: Zone helpers, mirrored to the edge

**Files:**
- Create: `src/lib/timeZones.ts` (port from design branch), `src/lib/timeZones.test.ts`
- Modify: `scripts/mirrors.manifest.json` (file mirror to `supabase/functions/_shared/timeZones.ts`)

**Interfaces:**
- Produces: `DEFAULT_TIME_ZONE = 'Europe/Berlin'`; `isTimeZone(z: string): boolean`; `safeZone(z: string | null | undefined, fallback?: string): string`; `detectedTimeZone(): string`; `zoneOffsetLabel(zone, at?: Date): string` ("GMT+1"); `zoneCity(zone): string`; `dateKeyIn(zone, at: Date): string` ("2026-12-17"); `hourIn(zone, at: Date): number`; `clockIn(zone, at: Date, seconds?: boolean): string`; `wallClockToInstant(dateKey: string, hhmm: string, zone: string): Date`; `convertWallClock(dateKey, hhmm, fromZone, toZone): { time: string; dayShift: number }`; `endOfDayIn(zone, dateKey): Date`; `zoneForDate(d: { city?: { time_zone: string | null } | null }, orgZone: string): string`.
- No `window`/DOM use, so the edge mirror type-checks under Deno.

- [ ] **Step 1: Failing tests:** `dateKeyIn('Europe/London', 2026-12-17T00:11Z) === '2026-12-17'` and `dateKeyIn('America/New_York', same) === '2026-12-16'`; `convertWallClock('2026-12-16','23:30','Europe/London','Europe/Berlin')` → `{ time: '00:30', dayShift: 1 }`; `wallClockToInstant('2027-03-28','02:30','Europe/Berlin').toISOString() === '2027-03-28T01:30:00.000Z'`; `hourIn('Europe/Berlin', 2026-07-01T17:00Z) === 19`; `safeZone('Mars/Base') === 'Europe/Berlin'`; `endOfDayIn('Europe/London','2026-12-16')` is `2026-12-17T00:00:00Z`.
- [ ] **Step 2:** `npx vitest run src/lib/timeZones.test.ts` fails.
- [ ] **Step 3:** Implement with `Intl.DateTimeFormat(...).formatToParts`; `wallClockToInstant` iterates the offset twice so DST gaps resolve forward.
- [ ] **Step 4:** Tests pass; `npm run sync:mirrors:check` passes; `deno check` on the mirror.
- [ ] **Step 5:** Commit `add time zone helpers`.

### Task 3: Hooks for the effective zones

**Files:**
- Create: `src/hooks/useTimeZones.ts`, `src/hooks/useTimeZones.test.tsx`
- Modify: `src/features/auth/AuthContext.tsx` (org row select includes `time_zone`), `src/data/orgs.ts` (`setOrgTimeZone(client, orgId, zone)` over the RPC), `src/data/cities.ts` (`setCityTimeZone(client, cityId, zone | null)`), the show date selects that join `city:cities(id, name)` gain `time_zone`.

**Interfaces:**
- Produces: `useOrgTimeZone(): string`; `useMyTimeZone(): string` (profile `time_zone`, else device, else org); `useZoneForDate(date): { venueZone: string; viewerZone: string; differs: boolean }`.

- [ ] Steps: failing hook tests (org without zone → Berlin; city zone wins; profile zone wins over device), implement, pass, commit `add time zone hooks`.

### Task 4: Settings UI: workspace zone, city zones, booking copy

**Files:**
- Create: `src/components/timeZones/TimeZonePicker.tsx` (+ test), port from design branch with strings moved to `common:timeZone.*`
- Modify: `src/components/settings/OrganizationTab.tsx` (field + confirm dialog as designed; admin only, read-only for producers), `src/components/settings/castsCoverage/CoveragePanel.tsx` (zone line, clock button, add-city hint), `src/components/settings/bookingFlow/FlowTimeline.tsx`, `src/lib/bookingFlow.ts` (`berlinTime` → `workspaceTime(hour, zone)` returning "19:00 Berlin time"), `src/components/minis/illustrations/SettingsMini.tsx`, `src/i18n/locales/{en,de}/*.json`, `src/lib/emailTemplates/coverage.ts` trigger text, `src/lib/help/items.ts`, `public/changelog.md` (+ regenerate json), `docs/system-map.md` + `src/data/systemMap.ts` (digest hours now in workspace zone).

- [ ] Steps: component tests first (picker filters by city name; choosing a zone on Organization opens the confirm and only `Change time zone` calls `setOrgTimeZone`; city clock "Same as workspace" writes `null`; add-city hint shows for "Lisbon" and not for "Paris" while the workspace is Berlin). Implement, `npm run lint`, both `tsc` projects, commit per surface.

### Task 5: Daily sends at the workspace hour

**Files:**
- Modify: `supabase/functions/send-offer-digest/index.ts`, `supabase/functions/send-confirmation-digest/index.ts`, `supabase/functions/_shared/settings.ts` (comment on the key names), their tests.

**Interfaces:**
- Consumes: `_shared/timeZones.ts` `hourIn`, `dateKeyIn`; org row `time_zone`.

- [ ] **Step 1: Failing Deno tests:** org in `Europe/London` with hour 19 is sent at `19:00Z` (winter) and skipped at `18:00Z`; Berlin org with hour 19 is sent at `18:00Z` in winter and `17:00Z` in summer; email date line formats in the org zone.
- [ ] **Step 2–4:** Move the hour check inside the per-org loop using `hourIn(org.time_zone, now)`; replace the Berlin date formatting; run `deno test --allow-all supabase/functions/send-offer-digest supabase/functions/send-confirmation-digest`.
- [ ] **Step 5:** Commit `send daily digests at the workspace hour`.

After these five tasks nothing has changed for a Berlin org.

---

## Part 2: Venue clock everywhere (replace Berlin)

### Task 6: App date logic uses the date's zone

**Files (modify):** `src/lib/dates.ts` (`berlinDateKey`, `formatBerlinTime` become `dateKeyIn` / `clockIn` callers taking a zone; remove the Berlin names), `src/lib/cockpitCast.ts`, `src/lib/bookingCockpit.ts`, `src/lib/autopilot/today.ts`, `src/lib/bookings/timingCopy.ts` (`berlinNoteFor` → zone-aware note), `src/lib/calendar/needsYou.ts`, `src/lib/demo/staleness.ts`, `src/lib/platform/onboardingFunnel.ts`, `src/lib/notifications/scheduleChangeCopy.ts`, `src/lib/runOfShow/publicView.ts`, `src/components/shows/date/CockpitRail.tsx`, `CockpitCastList.tsx`, `src/components/calendar/surface/DayDetail.tsx`, `src/components/dashboard/ArtistNextShowCard.tsx`, `src/components/layout/AutopilotStatusCard.tsx`, `src/components/bookings/setup/{FlowStep,TimingStep}.tsx`, `src/components/getRunning/HowThisOrgWorks.tsx`, `src/hooks/{useAutopilotToday,useBookingSetup,useFirstRunMetrics,useMyRunOfShowDates,useQuickStart}.ts`, `src/data/{autopilot,runOfShow,settings}.ts`, `src/lib/trust/facts.ts`.
- Rule per call site: a date's "today"/"past" uses `zoneForDate(date, orgZone)`; an org-wide "today" (Today board, autopilot) uses the org zone. Each changed pure function takes the zone as a parameter; existing tests gain a London case.
- [ ] Steps per module: add the failing London/New York case to its existing test, change the signature, update callers, run that test file, commit.

### Task 7: Edge functions use the date's zone

**Files (modify):** `supabase/functions/_shared/tierFill.ts`, `expire-offers/index.ts`, `import-sheet-dates/index.ts`, `run-of-show-ops/expiry.ts` (`berlinEndOfDay` → `endOfDayIn(zone, day)`), `run-of-show-ops/index.ts`, `provision-org/index.ts` (accept optional `time_zone`, default Berlin), `_shared/bookingFlow.ts`.
- [ ] Steps: failing Deno test per function with a London org or city, implement, `deno test` + `deno check`, commit.

### Task 8: SQL live calling and copy use `show_date_time_zone`

**Files:**
- Modify: `supabase/migrations/20261217100000_time_zones.sql` (append: redefine `start_run_of_show_live` from the `20261217010000` body with `show_date_time_zone(v_show_date)` in place of `'Europe/Berlin'`; carry every other line unchanged)
- Test: extend `supabase/tests/run_of_show_live.test.sql`
- [ ] Steps: failing pgTAP (London date that is "today" in London but not in Berlin at 23:30Z gets a planned start), migration, pass, commit.

### Task 9: Venue label and "your time" on the date sheet and live bar

**Files (modify):** `src/components/shows/ShowDateDetailSheet.tsx`, `src/components/shows/date/{CockpitHeader,CockpitRail}.tsx`, `src/components/runOfShow/live/{LiveBar,CallerPhone,useLiveClock,GoLiveButton}.tsx`, `src/pages/RunOfShowPage.tsx`, `src/components/runOfShow/ShareRunOfShowDialog.tsx` ("Ends at midnight, London time"), i18n.
- Show the zone label and the chip only when `differs`; a Berlin org seen from Berlin looks exactly like today.
- [ ] Steps: component tests (London date from Berlin shows "23:30 London time" and "00:30 Thu, your time in Berlin"; Berlin date from Berlin shows neither), implement as in the design branch, help + changelog bullet, commit.

---

## Part 3: Personal time zone

### Task 10: Account row and device zone

**Files (modify):** `src/pages/ProfilePage.tsx` (row as designed; Automatic stores `null`), `src/data/profiles.ts`, `src/features/auth/AuthContext.tsx` (after sign-in, write `detected_time_zone` when it differs from the stored one), i18n, help.
- [ ] Steps: tests (Automatic saves `time_zone: null`; a fixed choice saves the IANA name; detected zone written once per change), implement, commit.

### Task 11: Personal moments in the person's zone

**Files (modify):** formatting of answer-by deadlines, chat timestamps and notifications (`src/lib/dates.ts` `formatTimestampLocal`/`formatTimeShort` take the viewer zone from `useMyTimeZone`), transactional email date lines resolve the recipient's `coalesce(time_zone, detected_time_zone, org zone)`, `export_my_data` adds both profile columns (appended to `20261217100000_time_zones.sql`), `docs/legal/privacy-policy.{en,de}.md` + `src/lib/trust/facts.ts`.
- [ ] Steps: failing tests per formatter and one email template test with a New York recipient, implement, pgTAP for `export_my_data`, commit.

---

## Order and ownership

Stefan 2026-12-17: **one PR** for all of it. The three parts above are commit groups on one branch, in that order. Use a single migration, `20261217100000_time_zones.sql`, holding Task 1, Task 8 and the `export_my_data` change from Task 11 (re-check main for a later migration right before asking for the merge, and rename if one landed). Auto fix on, `npm run verify:fast`, pgTAP for the migration, before/after screenshots in the PR body.
