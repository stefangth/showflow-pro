# Shared Sample Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin or production team member open a shared, read-only sample workspace of their own workspace type and language, and click through the real app screens as an admin or as the sample artist.

**Architecture:** Four sample orgs (`production`/`staffing` × `en`/`de`), flagged by `organizations.sample_kind` + `sample_lang`. A `BEFORE` trigger on every org-scoped table refuses all changes to sample orgs unless a transaction-local switch is on, so visitors can safely get an ordinary `admin` seat (`org_memberships.sample_until`). A `sample-ops` edge function provisions the orgs and synthetic artist users and runs the nightly reseed; an hourly SQL cron removes expired seats. The frontend adds an entry card on Get running, a banner with an admin/artist view switch (reusing `viewAsUser`), and one calm toast for refused writes.

**Tech Stack:** Postgres (plpgsql, pgTAP, pg_cron, pg_net), Deno edge functions, React 18 + TypeScript, React Query v5, react-i18next, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-shared-sample-workspace-design.md` (approved; viewer access and the database guard were revised and re-approved on 2026-12-03). Read it before starting.

## Global Constraints

- Migrations are new files under `supabase/migrations/` with a `YYYYMMDDHHMMSS_` prefix later than `20261202123109`; never edit an existing migration. They are applied by the merge, never by hand.
- After the migrations exist, regenerate types against the local stack: `npm run local:reset`, then `npx supabase gen types typescript --local > src/integrations/supabase/types.ts`, then `npm run sync:mirrors`. Never hand-edit `types.ts`.
- No raw values in UI code; use `src/components/ui` primitives and tokens (`docs/ui-conventions.md`). Uppercase text is `<Eyebrow>`, status colour from `TONES`.
- Copy through `t()` in EN and DE, German Du-form, no em or en dashes, no exclamation marks, vocabulary variables (`{{artist}}`, `{{Show}}`) instead of bare nouns. `keyParity.test.ts`, `copyLint.test.ts` and `vocabularyLint.test.ts` must pass.
- Edge functions export `handle(req, deps)` and use `_shared/http.ts`, `_shared/auth.ts`, `realDeps()`; tests use `makeFakeDeps`.
- Data access in `src/data/<domain>.ts` taking the client as a parameter; hooks are thin wrappers; tests use `src/test/supabaseFake.ts`.
- Every `SECURITY DEFINER` function called by an edge function with the service key gets `grant execute ... to service_role`, asserted with `has_function_privilege` in pgTAP.
- The refusal is identified by the exact message `sample_read_only` (SQL `raise exception 'sample_read_only'`, edge `{ error: "sample_read_only" }` with status 403).
- The sales demo must behave exactly as before: `e2e/demo-mode.spec.ts` stays green, and no `is_demo` check is loosened except where this plan says so.
- Update `docs/system-map.md` and `src/data/systemMap.ts` together for every new trigger, cron and function.

## Review Focus

1. **A seat expires while the visitor is still looking.** The hourly cleanup removes it; every read then returns nothing. Expected: the banner area shows "You left the sample" with a link back, never a crash or an empty Today. Test in Task 8.
2. **A write that goes through a `SECURITY DEFINER` RPC** (`rename_org`, `set_org_member_role`, `remove_org_member`, `create_main_cast`) while in a sample. Expected: refused with `sample_read_only`, nothing changed. Test in Task 1.
3. **The nightly reseed runs while someone is looking.** Expected: they see the old data until the reseed commits, never an empty org. Test in Task 2 (one transaction; assert no intermediate commit by running reseed inside a pgTAP transaction and checking counts after).
4. **A German speaker whose own org lacks `language_packages`.** The app shows English, so they must land in the English sample. Test in Task 9.
5. **The visitor is a super-admin, or already holds a seat in another sample.** Expected: opening a sample leaves exactly one sample seat for that user, and a super-admin's non-sample access is untouched. Test in Task 4.

---

### Task 1: Sample flags and the read-only guard

**Files:**
- Create: `supabase/migrations/20261203120000_sample_readonly_guard.sql`
- Test: `supabase/tests/sample_readonly_guard.test.sql`

**Interfaces:**
- Produces: columns `organizations.sample_kind text null` (check in `('production','staffing')`), `organizations.sample_lang text null` (check in `('en','de')`), partial unique index on `(sample_kind, sample_lang)` where `sample_kind is not null`, `org_memberships.sample_until timestamptz null`; functions `public.is_sample_org(p_org uuid) returns boolean` (stable, security definer), `public.sample_write_allowed() returns boolean` (true iff `current_setting('showflow.sample_write', true) = 'on'`); trigger function `public.guard_sample_readonly()`; trigger `zz_sample_readonly_guard` on every public table with an `org_id` column and `zz_sample_readonly_guard_org` on `organizations` (checks `id`).

- [ ] **Step 1: Write the failing pgTAP test** `sample_readonly_guard.test.sql` with these assertions:
  - every table in `information_schema.columns` where `table_schema = 'public' and column_name = 'org_id'` and the table is a base table has a trigger named `zz_sample_readonly_guard` (one `is()` on the count of tables without it = 0);
  - as an `authenticated` user holding an `admin` membership in a sample org: `insert into shows`, `update shows`, `delete from shows` each `throws_ok(..., 'P0001', 'sample_read_only')`;
  - the same user calling `rename_org(sample_org, 'x')` and `remove_org_member` on another member throws `sample_read_only`;
  - `update organizations set name = 'x' where id = sample_org` as `postgres` throws `sample_read_only`;
  - after `select set_config('showflow.sample_write', 'on', true)` the same insert succeeds;
  - an identical insert into a non-sample org succeeds without the switch;
  - `delete from org_memberships where org_id = sample_org` without the switch throws.
- [ ] **Step 2: Run it and see it fail.** Run: `npm run local:up && supabase test db` — Expected: FAIL, `sample_kind` does not exist.
- [ ] **Step 3: Write the migration.** The trigger function checks `OLD.org_id` on UPDATE/DELETE and `NEW.org_id` on INSERT/UPDATE (both when present), raises `sample_read_only` with `errcode = 'P0001'` when either is a sample org and `sample_write_allowed()` is false, and returns `NEW`/`OLD` otherwise. Attach it with a `DO` loop over the information_schema query above (`for each row`, `before insert or update or delete`). The `zz_` prefix makes it fire after the existing `org_id` derivation triggers (Postgres fires same-timing triggers alphabetically).
- [ ] **Step 4: Run the test and see it pass.** Run: `supabase test db` — Expected: PASS, and the whole pgTAP suite still passes (no existing test writes to a sample org).
- [ ] **Step 5: Commit** — `git add supabase/migrations/20261203120000_sample_readonly_guard.sql supabase/tests/sample_readonly_guard.test.sql && git commit -m "add sample org flags and read-only guard"`

### Task 2: Sample state, production content and the reseed

**Files:**
- Create: `supabase/migrations/20261203120100_sample_reseed.sql`
- Test: `supabase/tests/sample_reseed.test.sql`

**Interfaces:**
- Consumes: Task 1 columns and `sample_write_allowed()`.
- Produces: table `public.sample_state (org_id uuid pk references organizations on delete cascade, artist_user_id uuid null references auth.users on delete set null, artist_name text not null, seeded_on date null, seed_version int not null default 0)` with RLS on and one SELECT policy `is_org_member(auth.uid(), org_id)`; constant function `public.sample_seed_version() returns int` (immutable, returns `1`); `public.reseed_sample_org(p_org uuid) returns void`; `public.reseed_sample_orgs(p_force boolean default false) returns int` (number reseeded). Both security definer, granted to `service_role` only.

- [ ] **Step 1: Write the failing pgTAP test** asserting, for a production sample org created in the test with a `sample_state` row (`artist_name = 'Lena Hoffmann'`, a test `artist_user_id`):
  - `reseed_sample_org(org)` leaves 24 `show_dates` and 16 `artists`, and the artist named `Lena Hoffmann` has `user_id = artist_user_id`;
  - `sample_state.seeded_on = (now() at time zone 'Europe/Berlin')::date` and `seed_version = sample_seed_version()`;
  - running it twice leaves the same counts (wipe works);
  - `reseed_sample_orgs(false)` returns 0 when every sample is already seeded today at the current version, and 1 after `seed_version` is set to 0;
  - after reseed, `showflow.sample_write` is not `'on'` in the session (`current_setting(..., true)` is null or `'off'`);
  - `has_function_privilege('service_role', 'public.reseed_sample_orgs(boolean)', 'execute')` is true and the same for `authenticated` is false.
- [ ] **Step 2: Run it and see it fail.** Run: `supabase test db` — Expected: FAIL, `sample_state` does not exist.
- [ ] **Step 3: Write the migration.** Re-create `wipe_demo_org` and `seed_demo_org` by copying their latest bodies verbatim (`20260816205135_demo_mode_seed_rpcs.sql` for wipe, `20261201164852_demo_seed_language_neutral.sql` for seed) and changing only their guard lines: wipe accepts `is_demo or sample_kind is not null`; seed accepts `is_demo or sample_kind = 'production'`. Wipe must not touch `sample_state`. The demo seed also upserts a `demo_state` row (`on conflict (org_id) do update`); that row is harmless for a sample org because every demo surface gates on `is_demo`. `reseed_sample_org` sets the switch with `set_config('showflow.sample_write','on', true)`, calls `wipe_demo_org`, then `seed_demo_org(p_org, 'full', null, sample_lang)` or `seed_staffing_sample(p_org, sample_lang)` (Task 3; until it exists, raise for staffing), links the artist by name, stamps `sample_state`, and sets the switch back to `'off'`. `reseed_sample_orgs` loops over sample orgs where `p_force` or `seeded_on` is not today (Berlin) or `seed_version < sample_seed_version()`, each in its own `begin ... exception` block so one failure does not stop the others, and returns the count. The whole per-org reseed runs inside the caller's transaction, so visitors never see a half-seeded org.
- [ ] **Step 4: Run the test and see it pass.** Run: `supabase test db` — Expected: PASS.
- [ ] **Step 5: Run the demo e2e to prove the demo is unchanged.** Run: `npx playwright test --config=e2e/playwright.config.ts e2e/demo-mode.spec.ts` — Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "add sample state and nightly reseed for production samples"`

### Task 3: Staffing sample content

**Files:**
- Create: `supabase/migrations/20261203120200_seed_staffing_sample.sql`
- Test: `supabase/tests/seed_staffing_sample.test.sql`

**Interfaces:**
- Consumes: Task 2 `reseed_sample_org` (replace its staffing `raise` with the call).
- Produces: `public.seed_staffing_sample(p_org uuid, p_lang text default 'en') returns void` (security definer, refuses unless `sample_kind = 'staffing'` and `sample_write_allowed()`).

Content, fixed by the spec (owner-approved): agency org name "Crew & Co Event Staffing"; cities Berlin, Hamburg, München; four shows (`program` = client, `sub_program` = event): Messe Berlin / Trade fair, Autohaus Nord / Car launch, Stadtwerke / Summer party, Kongresshaus / Medical congress; skills Host, Bar staff, Promoter, Cloakroom, each required by at least one show; 16 artists with synthetic names and `@example.com` emails, mixed skills, 3 with one blocked date each; the sample artist **Mila Schröder** (Host). Dates computed from the Berlin "today" like the demo seed: 24 shift dates, 16 fully filled, 8 with tier-1 offers out, of which 2 are staged to lapse at 17:00 Berlin the day after tomorrow; Mila has exactly 2 open offers (`suggested`) and 1 `confirmed` booking; 3 issued hire orders (no PDFs). The Everyone team is created by the existing `artists` insert trigger (the org's `org_kind` is `staffing`); do not insert it by hand. Names read the same in EN and DE; the chat message, blocked-date reason, cancel reason and contract terms follow `p_lang`, with the same wording rules as the demo seed. Set `showflow.demo_seeding = 'on'` around inserts so hire-order drafting does not fire.

- [ ] **Step 1: Write the failing pgTAP test** asserting after `reseed_sample_org(staffing_org)`: 4 shows, 24 show_dates, 16 artists, 4 skills each referenced by `show_required_skills`, one cast with `auto_kind = 'everyone'` containing all 16 artists, 16 dates `fully_filled`, Mila has 2 `suggested` and 1 `confirmed` bookings, 3 hire orders with status `issued`, and every artist email ends in `@example.com`; with `p_lang = 'de'` the chat message differs from `'en'` while every show `program` is identical.
- [ ] **Step 2: Run it and see it fail.** Run: `supabase test db` — Expected: FAIL, function does not exist.
- [ ] **Step 3: Write `seed_staffing_sample`**, modelled on `seed_demo_org`'s structure (index map of artists, offsets array, story staging, final GUC reset), and wire it into `reseed_sample_org`.
- [ ] **Step 4: Run the test and see it pass.** Run: `supabase test db` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "add staffing sample content"`

### Task 4: Opening and leaving a sample

**Files:**
- Create: `supabase/migrations/20261203120300_sample_seats.sql`
- Test: `supabase/tests/sample_seats.test.sql`

**Interfaces:**
- Produces:
  - column `organizations.sample_opened_at timestamptz null` (funnel signal on the visitor's real org);
  - `public.open_sample(p_from_org uuid, p_lang text) returns uuid` (security definer, `authenticated`): caller must have `admin` or `producer` in `p_from_org`, which must not be a sample; picks the sample org with `sample_kind = (select org_kind from organizations where id = p_from_org)` and `sample_lang = p_lang`, falling back to `'en'`; with the switch on, deletes the caller's other sample seats, inserts `(user_id, org_id, role) = (auth.uid(), sample, 'admin')` with `sample_until = now() + interval '1 day'` (or refreshes it if present), stamps `sample_opened_at = coalesce(sample_opened_at, now())` on `p_from_org`; returns the sample org id;
  - `public.leave_sample() returns void` (`authenticated`): deletes the caller's sample seats;
  - `public.cleanup_sample_seats() returns int`: deletes seats with `sample_until < now()`;
  - `public.sample_info(p_org uuid) returns table (kind text, lang text, artist_user_id uuid, artist_name text)` (`authenticated`, only for members of `p_org`);
  - pg_cron job `sample-seat-cleanup`, `'23 * * * *'`, running `select public.cleanup_sample_seats()`.

- [ ] **Step 1: Write the failing pgTAP test** asserting: an artist of the real org calling `open_sample` throws; a producer gets back the staffing sample id when their org is `staffing`; calling it twice with different languages leaves exactly one sample seat for that user; `sample_opened_at` is set on the real org and unchanged by a second call; the caller can now `select` the sample's `show_dates` but `insert` still throws `sample_read_only`; `leave_sample()` removes the seat; a seat with `sample_until` in the past is removed by `cleanup_sample_seats()`, which returns 1; a super-admin can open and leave a sample and keeps `is_super_admin`; `sample_info` returns the artist user id for a member and nothing for a non-member.
- [ ] **Step 2: Run it and see it fail.** Run: `supabase test db` — Expected: FAIL.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run the test and see it pass.** Run: `supabase test db` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "add open and leave sample rpcs with hourly seat cleanup"`

### Task 5: Edge functions: refusal, exclusions and `sample-ops`

**Files:**
- Modify: `supabase/functions/_shared/auth.ts` (`requireOrgRole`, `requireCronOrRole`), `supabase/functions/_shared/settings.ts` (`getActiveOrgs`), `supabase/functions/airtable-poll/index.ts`, `supabase/functions/send-transactional-email/index.ts`, `supabase/functions/platform-list-users/index.ts`, `supabase/config.toml`
- Create: `supabase/functions/_shared/sample.ts`, `supabase/functions/sample-ops/index.ts`, `supabase/functions/sample-ops/index.test.ts`, `supabase/migrations/20261203120400_sample_reseed_cron.sql`
- Test: `supabase/functions/_shared/auth.test.ts`, `supabase/functions/_shared/settings.test.ts`, `supabase/functions/sample-ops/index.test.ts`

**Interfaces:**
- Produces: `isSampleOrg(admin: SupabaseClient, orgId: string): Promise<boolean>` in `_shared/sample.ts`; `SAMPLE_READ_ONLY = "sample_read_only"`; `requireOrgRole` returns `{ ok: false, response: json({ error: "sample_read_only" }, 403) }` for a sample org after the role check passes; `getActiveOrgs` filters `sample_kind is null`; `sample-ops` actions `reseed` (cron secret or super-admin; first provisions missing samples, then calls `reseed_sample_orgs(force)`; body `{ action: "reseed", force?: boolean }`) returning `{ ok: true, provisioned: number, reseeded: number }`.
- Provisioning (inside `reseed`, idempotent): for each of the four `(kind, lang)` pairs with no org, insert the org (`name` `Theater am Ring` for production, `Crew & Co Event Staffing` for staffing, `org_kind = kind`, `sample_kind`, `sample_lang`, `status = 'active'`), enable every entitlement in `FEATURE_KEYS`, create a synthetic auth user `sample-<kind>-<lang>@example.com` with `email_confirm: true` and `ban_duration: "876000h"` (can never sign in), give it an `artist` membership, and insert `sample_state` (`artist_name` = `Lena Hoffmann` for production, `Mila Schröder` for staffing). All writes go through the RPC `provision_sample_org(p_kind text, p_lang text, p_artist_user_id uuid) returns uuid` added in this task's migration (security definer, sets the switch, granted to `service_role`).

- [ ] **Step 1: Write failing Deno tests:** `requireOrgRole` on a sample org returns 403 `sample_read_only` for an admin and still 401/403 as before for non-members; `getActiveOrgs` query includes the `sample_kind` null filter (fake client records it); `sample-ops` with no auth returns 401; with the cron secret it calls `provision_sample_org` four times on an empty fake and once `reseed_sample_orgs`, then on a second run provisions 0; `send-transactional-email` for a sample org returns 403 without calling `sendEmail`; `airtable-poll` skips sample orgs; `platform-list-users` omits sample memberships from each user's org list.
- [ ] **Step 2: Run and see them fail.** Run: `deno test --allow-all --node-modules-dir=none supabase/functions/` — Expected: the new tests FAIL.
- [ ] **Step 3: Implement**, add `[functions.sample-ops]` with `verify_jwt = false` to `config.toml`, and schedule `sample-reseed` at `'41 3 * * *'` with the `net.http_post` + `cron_health_dispatch` pattern used by `health-rollup` in `20260809140000_functions_base_url_env_resolver.sql` (90 s timeout).
- [ ] **Step 4: Run the whole edge suite and see it pass.** Run: `deno test --allow-all --node-modules-dir=none supabase/functions/ && deno check --node-modules-dir=none supabase/functions/*/index.ts` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "refuse sample orgs at the edge and add sample-ops reseed"`

### Task 6: Hide samples from platform surfaces

**Files:**
- Create: `supabase/migrations/20261203120500_hide_samples_from_platform.sql`
- Test: `supabase/tests/sample_platform_hidden.test.sql`

**Interfaces:**
- Produces: `platform_org_stats()` and `platform_onboarding_milestones()` re-created from their latest bodies with `and o.sample_kind is null` added to their org filter; the onboarding RPC also returns `sample_opened_at` as a new column (append it at the end of the `returns table`).

- [ ] **Step 1: Write the failing pgTAP test:** as a super-admin, neither RPC returns a sample org; `platform_onboarding_milestones()` returns `sample_opened_at` for a real org that opened a sample.
- [ ] **Step 2: Run and see it fail.** Run: `supabase test db` — Expected: FAIL.
- [ ] **Step 3: Write the migration** (drop and re-create where the return type changes; keep grants identical).
- [ ] **Step 4: Run and see it pass.** Run: `supabase test db` — Expected: PASS.
- [ ] **Step 5: Regenerate types** per Global Constraints and run `npx tsc -p tsconfig.app.json --noEmit` — Expected: no errors.
- [ ] **Step 6: Commit** — `git commit -m "hide sample orgs from platform stats and funnel"`

### Task 7: Frontend data, hooks and org handling

**Files:**
- Create: `src/lib/sample.ts`, `src/lib/sample.test.ts`, `src/data/sample.ts`, `src/data/sample.test.ts`, `src/hooks/useSample.ts`
- Modify: `src/features/auth/AuthContext.tsx` (fallback org), `src/components/layout/OrgSwitcher.tsx`, `src/features/auth/ProtectedRoute.tsx` (NoOrg gate), `src/data/platform.ts` (`sample_opened_at` on `MilestoneRow`)

**Interfaces:**
- Produces in `src/lib/sample.ts`: `isSampleOrg(org: { sample_kind?: string | null } | null): boolean`; `realOrgs<T extends { sample_kind?: string | null }>(orgs: T[]): T[]`; `SAMPLE_RETURN_KEY = "showflow.sampleReturnOrg"`; `isSampleReadOnlyError(err: unknown): boolean` (true for a PostgREST error or edge error whose message or `error` is `sample_read_only`).
- Produces in `src/data/sample.ts`: `openSample(client, args: { fromOrgId: string; lang: "en" | "de" }): Promise<string>`; `leaveSample(client): Promise<void>`; `fetchSampleInfo(client, args: { orgId: string }): Promise<{ kind: OrgKind; lang: "en" | "de"; artistUserId: string | null; artistName: string } | null>`.
- Produces in `src/hooks/useSample.ts`: `useOpenSample()` (mutation: stores the current org id under `SAMPLE_RETURN_KEY`, calls `openSample`, `refreshOrgs()`, `switchOrg(id)`, navigates to `ROUTES.DASHBOARD` (the Today page, `/today`)); `useLeaveSample()` (mutation: `leaveSample`, `setViewAsUser(null)`, `switchOrg(stored id ?? first real org)`, clears the key, navigates to `ROUTES.GET_RUNNING`); `useSampleInfo()` (query `['sample', 'info', orgId]`, enabled only in a sample org).
- AuthContext: when the stored org id is missing or gone, the fallback is the first org of `realOrgs(orgs)`, then `orgs[0]`.

- [ ] **Step 1: Write failing tests:** `realOrgs` drops samples and keeps order; `isSampleReadOnlyError` is true for `{ message: "sample_read_only" }` and `{ error: "sample_read_only" }`, false for others; `openSample` calls `rpc("open_sample", { p_from_org, p_lang })` and returns the id, throwing on error; `leaveSample` calls `rpc("leave_sample")`; `fetchSampleInfo` maps the row; OrgSwitcher with one real org plus one sample renders the single-org state (no switcher); ProtectedRoute with only a sample org shows NoOrgScreen.
- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run src/lib/sample src/data/sample src/components/layout/OrgSwitcher src/features/auth` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** Same command — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "add sample data access, hooks and org handling"`

### Task 8: Sample banner, artist view and the calm refusal

**Files:**
- Create: `src/components/sample/SampleBanner.tsx`, `src/components/sample/SampleBanner.test.tsx`, `src/components/sample/SampleLeftState.tsx`, `src/features/sample/sampleRefusal.ts`, `src/features/sample/sampleRefusal.test.ts`, `src/i18n/locales/en/sample.json`, `src/i18n/locales/de/sample.json`
- Modify: `src/components/layout/AppLayout.tsx` (render the banner above `<main>` next to `<DemoBar />`), `src/App.tsx` (`new QueryClient({ mutationCache: new MutationCache({ onError }) })`), the i18n namespace registration and `react-i18next.d.ts`

**Interfaces:**
- Consumes: Task 7 hooks and `isSampleReadOnlyError`.
- Produces: `handleSampleRefusal(err: unknown, api: { dismissAll: () => void; show: (message: string, id: string) => void }, message: string): boolean` in `sampleRefusal.ts`, which returns false for other errors and otherwise schedules (via `setTimeout(..., 0)`) `dismissAll()` then `show(message, "sample-read-only")` and returns true. `App.tsx` wires it with sonner's `toast.dismiss()` and `toast(message, { id })`; the scheduling lets component-level `onError` toasts fire first and then be cleared, so the visitor sees exactly one toast.

Copy (EN; DE in Du-form with the same meaning): banner `Sample workspace. Look around, nothing here can be changed.`; switch `Admin view` / `{{Artist}} view`; button `Back to my workspace`; refusal toast `This is a sample. Changes are off.`; left state `You left the sample.` with link `Open it again`.

Also in this task: a `Sample` pill (`StatusPill`, neutral tone) next to the org name in `OrgSwitcher` and in the profile subtitle (`AppLayout.tsx:150`) while in a sample org.

Artist view audit: before Step 3, list every artist-facing read (`useMyArtist`, the availability page, artist bookings and offer views) and check whether it filters by the effective user id on the client or relies on `auth.uid()` on the server (an RPC or an "own rows" policy). Pass the effective artist explicitly where it relies on `auth.uid()`. The visitor holds an admin seat, so admin-level reads return the rows; only the filter needs the effective id. Record the list in the commit message.

- [ ] **Step 1: Write failing tests:** `handleSampleRefusal` ignores other errors, and for a refusal calls `dismissAll` then `show` once with id `sample-read-only` after timers run; `SampleBanner` renders nothing outside a sample org; inside one it shows the copy, the switch, and the button; choosing the artist view calls `setViewAsUser({ id: artistUserId, email: "", roles: ["artist"] })` and choosing admin view clears it; with `artistUserId` null the artist option is disabled; when `useSampleInfo` errors or returns null while `currentOrg` is a sample (seat removed), `SampleLeftState` renders instead of the banner.
- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run src/components/sample src/features/sample` — Expected: FAIL.
- [ ] **Step 3: Implement** with existing primitives (`Button`, `ToggleGroup`, the layout tokens used by `DemoBar`).
- [ ] **Step 4: Run and see them pass,** plus `npx vitest run src/i18n` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "add sample banner, artist view and calm refusal toast"`

### Task 9: Entry card on Get running

**Files:**
- Create: `src/components/getRunning/sample/SampleEntryCard.tsx`, `src/components/getRunning/sample/SampleEntryCard.test.tsx`
- Modify: `src/components/getRunning/v3/GetRunningBoardV3.tsx` (render the card below the quick start card in both layouts, lines 358 and 435), `src/i18n/locales/{en,de}/sample.json`

**Interfaces:**
- Consumes: `useOpenSample()` from Task 7.

The card shows for `hasRole("admin") || hasRole("producer")` in a non-sample org, whatever the board's state. Copy (EN): title `See a finished example`; body `Open a sample {{Show}} workspace and look around as an admin or as one of the {{artists}}. Nothing you do there changes anything.`; button `Open the sample`. The language passed to `openSample` is the language the app currently renders (`i18n.resolvedLanguage`, which is already forced to `en` when `language_packages` is off).

- [ ] **Step 1: Write failing tests:** hidden for an artist and inside a sample org; visible for a producer; clicking calls `openSample` with the current org id and `"en"` when the app runs in English even if the browser prefers German; shows the pending state while opening and a `toast.error` when it fails.
- [ ] **Step 2: Run and see them fail.** Run: `npx vitest run src/components/getRunning/sample` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.** Same command — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "add sample entry card on get running"`

### Task 10: End to end, docs and help

**Files:**
- Create: `e2e/sample-workspace.spec.ts`
- Modify: `docs/system-map.md`, `src/data/systemMap.ts`, `src/lib/help/items.ts` (new item `A3.22`, EN + DE), `src/lib/minis` only if the Get running mini mentions examples (else no change), `supabase/seed.sql` (none: samples are provisioned by `sample-ops`, not seeded)

- [ ] **Step 1: Write the e2e spec:** call `sample-ops` `reseed` with the cron secret in `beforeAll` (helper in `e2e/helpers/`), sign in as the seeded producer, open Get running, click `Open the sample`, expect the banner and Today with data, switch to the artist view and expect Mila or Lena's open offers, try one write (rename a date) and expect exactly one toast `This is a sample. Changes are off.`, click `Back to my workspace` and expect the producer's own org on Get running and no sample in the org switcher.
- [ ] **Step 2: Run it and see it pass.** Run: `npx playwright test --config=e2e/playwright.config.ts e2e/sample-workspace.spec.ts e2e/demo-mode.spec.ts` — Expected: PASS.
- [ ] **Step 3: Update docs:** system map entries for `zz_sample_readonly_guard`, `sample-reseed` cron → `sample-ops` → `reseed_sample_orgs`, `sample-seat-cleanup` cron, and the edge refusal; help item `A3.22` ("What is the sample workspace?", admin role, surface "Get running board · sample card").
- [ ] **Step 4: Full fast verify.** Run: `npm run verify:fast` — Expected: every layer PASS.
- [ ] **Step 5: Commit** — `git commit -m "add sample workspace e2e, system map and help"`
