# Run of show: rename and foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Free the name "Run of show" by renaming the demo sales script, then lay the dark, tested foundation of the run of show module: entitlement, capabilities, tables with RLS, the timing library and the data-access layer.

**Architecture:** Phase 0 is a pure rename PR. Phase 1 foundation adds a `run_of_show` entitlement (ships dark), four org-scoped tables following the `show_slots` migration conventions, pure timing functions in `src/lib/runOfShow/`, and `fetchX(client, args)` / `mutateX(client, args)` functions in `src/data/runOfShow.ts` with thin hooks. No user-facing screen ships in this plan.

**Tech Stack:** React 18, TypeScript 5, Vitest, Supabase Postgres + pgTAP, Deno edge mirrors via `npm run sync:mirrors`.

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md`

**Scope of this plan:** spec Phase 0 and Phase 1 PRs 1 and 2. Phase 1 PRs 3 to 8 (editor and cockpit tab, copy from an earlier date, share links, export, demo seed, mini/help/trust/changelog) each get their own plan once this one has merged, because their UI and edge work builds on the interfaces produced here.

## Global Constraints

- Two PRs: PR A = Task 1 (rename). PR B = Tasks 2 to 5 (foundation). Branch per PR off `main`.
- Entitlement key `run_of_show`, `defaultEnabled: false`.
- Everything ships dark: no route, nav item or tab is registered in this plan.
- Migrations are created with `supabase migration new <name>`, never by hand-naming or editing existing files.
- Every new table: own `org_id`, BEFORE INSERT org derivation trigger, RLS enabled, base SELECT via `has_org_role(..., admin)` or `has_org_role(..., producer)` (not `is_org_member`, which would let every artist read every sheet), plus the booked-artist SELECT policy below; producers keep read access when their edit capability is off (only writes and share links are gated); writes per Task 2, RESTRICTIVE `org_isolation` policy, `zz_sample_readonly_guard`, `update_updated_at_column()` where `updated_at` exists, added to the `supabase_realtime` publication.
- "Booked" = booking status `soft_booked` or `confirmed`.
- Clock times are never stored. Durations are stored in seconds.
- Copy rules from `CLAUDE.md`: no em or en dashes, no exclamation marks, German Du-form, vocabulary variables instead of bare "artist" / "show".
- Verification before each PR: `npm run verify:fast`; PR B also `supabase test db` (local stack).

## Review Focus

1. A sheet whose anchor session time is null: timing must return relative times starting at 0:00, never throw or show "NaN".
2. Rows with `kind` `section` or `note` in the middle of items: they take no time and the next item starts where the previous item ended.
3. An artist from another org linked to a row: the insert must fail (same-org guard), not leak a name across tenants.
4. An artist with only a `suggested` offer on the date: must not get read access to the sheet.
5. A sample org: every write to the four tables must be rejected by the sample guard.
6. Two editors changing different cells of the same row at once: both edits survive.

Each line has a test in Task 3 (1, 2) or Task 2 (3, 4, 5, 6).

---

### Task 1: Rename the demo sales script to "Demo script" (PR A)

**Files:**
- Rename: `src/components/demo/RunOfShowRail.tsx` → `src/components/demo/DemoScriptRail.tsx` (export `DemoScriptRail`)
- Rename: `src/components/demo/RunOfShowRail.test.tsx` → `src/components/demo/DemoScriptRail.test.tsx`
- Rename: `src/pages/DemoRunOfShowPage.tsx` → `src/pages/DemoScriptPage.tsx` (default export `DemoScriptPage`, `document.title = "Demo script"`)
- Keep `DEMO_POPOUT_WINDOW_NAME = "showflow-run-of-show"` in `src/lib/demo/channel.ts` unchanged (an internal window name, never shown), so an already-open pop-out keeps working; add a comment saying why, and the Step 4 grep allows that line too.
- Modify: `src/config/app.config.ts` (`DEMO_RUN_OF_SHOW: '/demo/run-of-show'` → `DEMO_SCRIPT: '/demo/script'`)
- Modify: `src/App.tsx` (route for `ROUTES.DEMO_SCRIPT`, plus `<Route path="/demo/run-of-show" element={<Navigate to={ROUTES.DEMO_SCRIPT} replace />} />`)
- Modify: `src/components/layout/AppLayout.tsx`, `AppLayout.test.tsx`, `src/components/demo/DemoBar.tsx`, `SceneSelect.tsx`, `DemoBadge.tsx`, `SandboxLinkDialog.test.tsx`, `DemoSpotlight.test.tsx`, `src/features/demo/DemoContext.tsx`, `DemoContext.test.tsx`, `src/hooks/useDemo.ts`, `src/lib/demo/events.ts`, `channel.ts`, `scenes.ts`, `src/index.css` (comments and identifiers)
- Modify: `e2e/demo-mode.spec.ts` (rail filter text and pop-out URL `/\/demo\/script$/`)
- Modify: any hit outside the list above found by Step 4's grep (checked 2026-12-15: none in `docs/` outside `docs/superpowers`, `public/`, `src/i18n/locales/`, `src/lib/help/` or `src/data/systemMap.ts`, but re-run before the PR)
- Modify: `CLAUDE.md` (demo section: `RunOfShowRail` → `DemoScriptRail`, `ROUTES.DEMO_RUN_OF_SHOW (DemoRunOfShowPage)` → `ROUTES.DEMO_SCRIPT (DemoScriptPage)`)

**Interfaces:**
- Produces: `ROUTES.DEMO_SCRIPT = '/demo/script'`, `DemoScriptRail({ variant })`, `DemoScriptPage`. Nothing named run of show remains in demo code.

- [ ] **Step 1: Update the tests first.** In `DemoScriptRail.test.tsx` and `e2e/demo-mode.spec.ts`, expect the rail eyebrow text `Demo script` and the pop-out URL `/demo/script`. In `DemoContext.test.tsx`, expect `window.open` to be called with `'/demo/script'`. Add to `AppLayout.test.tsx` (or a new `src/App.redirects.test.tsx`): rendering `/demo/run-of-show` lands on `/demo/script`.
- [ ] **Step 2: Run** `npx vitest run src/components/demo src/features/demo src/components/layout` and confirm the new expectations fail.
- [ ] **Step 3: Do the renames** with `git mv`, then update identifiers, the eyebrow text (`<Eyebrow section>Demo script</Eyebrow>`), comments and `CLAUDE.md`.
- [ ] **Step 4: Check nothing is left (on PR A's branch only; later PRs add the module's own files):** `grep -rniE "run.?of.?show" src e2e docs public CLAUDE.md --exclude-dir=superpowers` prints only the redirect line in `src/App.tsx`, its test, and the kept window name in `src/lib/demo/channel.ts`.
- [ ] **Step 5: Verify:** `npm run verify:fast` passes.
- [ ] **Step 6: Commit and open PR A:** `git commit -m "rename demo run of show to demo script"`.

---

### Task 2: Entitlement, capabilities and tables (PR B)

**Files:**
- Modify: `src/lib/entitlements.ts` (`FeatureKey` + `FEATURE_REGISTRY.run_of_show = { key: "run_of_show", label: "Run of show", description: "Timed running order per show date with sharing and export.", defaultEnabled: false, short: "RS" }`)
- Regenerate: `supabase/functions/_shared/entitlements.ts` via `npm run sync:mirrors`
- Modify: `src/lib/capabilities.ts`: add `{ key: "producer_can_edit_run_of_show", action: "edit_run_of_show", role: "producer", group: "Run of show", label: "Edit run of show", description: "Production Team can build, copy and share run of show sheets.", risk: "standard", defaultEnabled: true, module: "run_of_show" }`; regenerate the mirror; update `public.capability_default()` in the migration
- Create: migration `run_of_show_schema` (via `supabase migration new run_of_show_schema`)
- Create: `supabase/tests/run_of_show_rls.test.sql`
- Modify: `src/lib/catalog.ts` + `catalog.test.ts`: `canHardDeleteDate({ synced, bookingCount, runOfShowRowCount = 0 })` returns false when `runOfShowRowCount > 0` (optional with a default so every commit typechecks; Task 4 wires the real count)
- Regenerate: `src/integrations/supabase/types.ts` and mirrors per `CLAUDE.md` "Regenerating the types"

**Migration contents (decisions, not SQL):**
- `run_of_show_sheets`: `id uuid pk`, `org_id`, `show_date_id uuid not null unique references show_dates on delete cascade`, `columns jsonb not null default` the four defaults `[{"key":"audio","label":"Audio","width":160,"visible":true}, light, video, notes]`, `copied_from_sheet_id uuid null references run_of_show_sheets on delete set null`, `created_by uuid`, timestamps. `org_id` derived from `show_dates`.
- `run_of_show_rows`: `id`, `org_id`, `sheet_id ... on delete cascade`, `position int not null`, `kind text not null check (kind in ('item','section','note'))`, `title text not null default ''`, `duration_seconds int null check (duration_seconds is null or duration_seconds between 0 and 86400)`, check `(kind = 'item') = (duration_seconds is not null)`, `cells jsonb not null default '{}'`, timestamps; unique `(sheet_id, position)` deferrable initially deferred. `org_id` derived from the sheet.
- `run_of_show_row_artists`: `id`, `org_id`, `row_id ... on delete cascade`, `artist_id references artists on delete cascade`, unique `(row_id, artist_id)`, same-org guard trigger on `artist_id` (mirrors the `skill_id` guard in `20260812130000_show_slots.sql`).
- `run_of_show_share_links`: shape of `demo_sandbox_links` plus `sheet_id ... on delete cascade`; SELECT for admin, or producer with `producer_can_edit_run_of_show` (it holds live tokens); no authenticated write policy.
- Artist read: one `STABLE SECURITY DEFINER` helper `is_booked_on_show_date(p_uid uuid, p_show_date uuid) returns boolean` (pinned `search_path`, joins `artists.user_id` and `bookings`) so the policy avoids RLS recursion and stays one cheap predicate for Realtime; then an extra SELECT policy, also requiring `is_feature_enabled(org_id, 'run_of_show')` so turning the module off hides sheets from artists (admin and producer reads stay ungated, so the data freezes read-only instead of vanishing, as `booking_flow` does when switched off), on sheets, rows and row artists for a user whose linked artist has a booking with status in (`soft_booked`,`confirmed`) on the sheet's show date.
- All four tables gated on `is_feature_enabled(org_id, 'run_of_show')` in their write policies, like `hire_orders`.
- Write policies: `has_org_role(auth.uid(), org_id, 'admin')` OR (`has_org_role(auth.uid(), org_id, 'producer')` AND `is_capability_enabled(org_id, 'producer_can_edit_run_of_show')`), the same shape as the `producer_can_manage_show_dates` policies.
- Sheet lock and version: a BEFORE INSERT/UPDATE/DELETE trigger on `run_of_show_rows` and `run_of_show_row_artists` (deletes included) first updates `run_of_show_sheets.updated_at = now()` for the parent sheet. That update takes the sheet row lock **before** the child row is written, so every write path (plain table updates included) locks sheet then row, the same order as the column RPCs. This removes the row-then-sheet deadlock and serializes the 301st-row check. Column RPCs update the sheet row directly, so the sheet's `updated_at` changes on every edit.
- Lock order rule (all RPCs and triggers): lock the sheet row first, then rows of `run_of_show_rows`.
- RPC `set_run_of_show_row_kind(p_row uuid, p_kind text, p_duration_seconds int) returns void`: switches kind and duration together (duration required for `item`, forced null otherwise), so a kind switch never violates the check.
- RPC `set_run_of_show_cell(p_row uuid, p_key text, p_value text) returns void`: takes `FOR NO KEY UPDATE` on the sheet row (the lock the version trigger takes anyway), so concurrent cell edits queue instead of deadlocking and can't race `set_run_of_show_columns` into re-adding an orphan key.
  It then raises unless `p_key` is the key of a column in the sheet's `columns`; then `cells = CASE WHEN p_value IS NULL THEN cells - p_key ELSE cells || jsonb_build_object(p_key, p_value) END`. SECURITY INVOKER so RLS applies.
- RPC `update_run_of_show_column(p_sheet uuid, p_key text, p_patch jsonb) returns void`: first `SELECT ... FOR UPDATE` on the sheet row, then merges `p_patch` (any of `label`, `width`, `visible`) into the one column with that key and rewrites the array, so concurrent edits to different columns serialize instead of losing one; adding, removing and reordering columns go through `set_run_of_show_columns(p_sheet uuid, p_columns jsonb)`, which replaces the list (rare, structural) and strips cell keys of removed columns from every row of the sheet in the same transaction. SECURITY INVOKER.
- RPC `set_run_of_show_row_artists(p_row uuid, p_artist_ids uuid[]) returns void`: in one statement pair, delete links whose `artist_id <> all(p_artist_ids)`, then insert the rest `on conflict do nothing`. SECURITY INVOKER.
- Note in the migration: the deferrable `unique (sheet_id, position)` cannot be an `ON CONFLICT` arbiter; upserts go by `id` only. New rows are appended by `insert_run_of_show_row(p_sheet uuid, p_after_row uuid null, p_kind text, p_duration_seconds int default null) returns uuid` (duration required for `item`, forced null otherwise, like `set_run_of_show_row_kind`), which shifts later positions and inserts in one transaction, so the client never picks a position.
- Delete guard at the database: a BEFORE DELETE trigger on `show_dates` raises when the date's sheet has rows, so a single direct delete can't silently wipe a running order (an empty sheet still cascades). It is skipped when the transaction-local GUC `showflow.bulk_delete = 'on'` is set. The migration sets that GUC at the top of the bulk deleters that already remove dates wholesale: `delete_org` (`20260622193255_delete_org.sql`), the demo wipe and reset (`20260816205135_demo_mode_seed_rpcs.sql`, deletes at lines 38 and 43) and the sample reseed (`20261203120100_sample_reseed.sql`, lines 75 and 80), each re-created with `create or replace` and otherwise unchanged. There is no depth-based skip: deleting a show cascades to its dates and the trigger fires there too, so a show with any populated sheet can't be hard deleted either. `canHardDeleteShow` in `src/lib/catalog.ts` gains the same `runOfShowRowCount` input (summed over the show's dates). `airtable-poll` never deletes dates (checked 2026-12-15).
- Limits as table checks: `char_length(title) <= 200`, every cell value `<= 2000` characters (check via a small immutable helper), `jsonb_array_length(columns) <= 12`, and, as the real row bound, a BEFORE INSERT trigger refusing a 301st row on a sheet, `pg_column_size(cells) <= 8192` per row (about 2.4 MB worst case per sheet). The 8 KB row cap is the binding limit; the constraint is named `run_of_show_rows_cells_size` so the editor can map its violation to a clear "This row is full" message.
- RPC `run_of_show_artist_names(p_sheet uuid) returns table(artist_id uuid, name text)`: SECURITY DEFINER, `search_path` pinned, returns display names only for artists linked on that sheet, and only if the caller can SELECT the sheet (checked inside with the same predicate as the policies). Booked artists can't read other `artists` rows under the existing RLS, so this is how they see co-performers' names. pgTAP: a booked artist gets the names; an unbooked one gets none.
- RPC `reorder_run_of_show_rows(p_sheet uuid, p_row_ids uuid[]) returns void`: admin/producer only, rewrites `position` to the array order in one statement; raises if the array is not exactly the sheet's row ids.

**Interfaces:**
- Produces: tables and types `RunOfShowSheet`, `RunOfShowRow`, `RunOfShowRowArtist` (row types from `Database`, re-exported in `src/types/index.ts`), RPCs `reorder_run_of_show_rows`, `insert_run_of_show_row`, `run_of_show_artist_names`, `set_run_of_show_row_kind`, `set_run_of_show_cell`, `update_run_of_show_column`, `set_run_of_show_columns`, `set_run_of_show_row_artists`, capability action `edit_run_of_show`, feature key `run_of_show`.

- [ ] **Step 1: Write the pgTAP test** `run_of_show_rls.test.sql` with these cases: producer of org A inserts a sheet, rows and row artists (passes); member of org B sees zero rows; an artist with a `confirmed` booking sees the sheet; an artist with a `suggested` offer sees nothing; linking an org B artist to an org A row raises; writes in a sample org raise the sample guard error; writes with the entitlement off raise; `reorder_run_of_show_rows` with a missing id raises; a producer with `producer_can_edit_run_of_show` turned off cannot insert or update (an admin still can); two `set_run_of_show_cell` calls on different keys of one row both survive; `set_run_of_show_cell` with a null value removes the key; `update_run_of_show_column` on two different keys both survive; an artist with a `confirmed` booking sees nothing once the entitlement is off; a `set_run_of_show_cell` call with a key that is not a column raises; removing a column with `set_run_of_show_columns` deletes that key from every row's `cells`; an artist record in the same org but linked to a different user grants nothing; a producer with the capability off reads no share links; deleting a show date whose sheet has rows raises, and one whose sheet is empty succeeds; `delete_org`, the demo wipe and the sample reseed all succeed with populated sheets; deleting a show whose date has a populated sheet raises; a title edit through a plain UPDATE and a column removal in two sessions both complete (two-connection test, as for concurrent cell edits); deleting a row, editing a cell and changing a column each change the sheet's `updated_at`; switching an item to a section through `set_run_of_show_row_kind` clears its duration; an artist calling `set_run_of_show_cell` gets a permission error, not a lock error; the occupied-position insert case uses `set constraints all immediate` to observe the error inside the test transaction; inserting a row at an occupied position directly fails at commit, while `insert_run_of_show_row` succeeds for an `item` with a duration and raises for an `item` without one; a 301st row, a 201-character title and a 13th column are refused; `set_run_of_show_row_artists` from `[a,b]` to `[b,c]` leaves exactly `[b,c]`; an `item` row without a duration and a `section` row with one both violate the check.
- [ ] **Step 2: Write the failing unit tests:** `catalog.test.ts` case `canHardDeleteDate({ synced: false, bookingCount: 0, runOfShowRowCount: 3 })` is `false`, and `canHardDeleteShow` with `runOfShowRowCount: 3` is `false`; entitlement registry test expects `run_of_show` default off; `capabilityDefaultsSql.test.ts` passes only once the SQL twin is updated.
- [ ] **Step 3: Run** `supabase test db` and `npx vitest run src/lib` and confirm the new cases fail.
- [ ] **Step 4: Create the migration** with `supabase migration new run_of_show_schema` and write it per the decisions above; update the entitlement and capability registries, run `npm run sync:mirrors`, regenerate types.
- [ ] **Step 5: Verify:** `supabase test db` passes, including `sample_readonly_guard.test.sql`; `npm run sync:mirrors:check` and both `tsc` projects pass.
- [ ] **Step 6: Commit:** `git commit -m "add run of show tables and entitlement"`.

---

### Task 3: Timing library

**Files:**
- Create: `src/lib/runOfShow/timing.ts`
- Test: `src/lib/runOfShow/timing.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `type TimedRowInput = { id: string; kind: 'item' | 'section' | 'note'; durationSeconds: number | null }`
  - `type TimedRow = { id: string; offsetSeconds: number; startClock: string | null }` where `startClock` is `"HH:MM"` or `null` when there is no anchor
  - `computeTimeline(rows: TimedRowInput[], anchor: string | null): TimedRow[]` (`anchor` is `"HH:MM"` or `"HH:MM:SS"` as stored in `session_n`)
  - `totalSeconds(rows: TimedRowInput[]): number`
  - `planDelta(totalSecs: number, plannedMinutes: number | null): { deltaSeconds: number; state: 'over' | 'under' | 'on' } | null`
  - Clock times floor to the minute: an item starting 90 s after `19:30` shows `19:31`. Test: items of 90 s and 60 s from `19:30` give `19:30`, `19:31`.
  - `formatDuration(seconds: number): string` (`"m:ss"` under an hour, `"h:mm:ss"` from one hour)
  - `anchorForSession(showDate: { session_1: string | null; session_2: string | null; session_3: string | null }, session: 1 | 2 | 3): string | null`

- [ ] **Step 1: Write the failing tests:**
  - three items of 300, 600, 120 s with anchor `"19:30:00"` give `startClock` `19:30`, `19:35`, `19:45` and `totalSeconds` 1020.
  - a `section` and a `note` between items take no time: the item after them starts at the previous item's end.
  - anchor `null` gives `startClock: null` and offsets 0, 300, 900.
  - crossing midnight: anchor `"23:50"` plus a 1200 s item gives next start `00:10`.
  - `planDelta(5400, 90)` is `{ deltaSeconds: 0, state: 'on' }`; `planDelta(5460, 90)` is `over` by 60; `planDelta(100, null)` is `null`.
  - `formatDuration(65)` is `"1:05"`, `formatDuration(3725)` is `"1:02:05"`.
  - `anchorForSession` returns `session_2` for 2 and `null` when that session is empty.
- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow/timing.test.ts`, expect failures (module missing).
- [ ] **Step 3: Implement** in `timing.ts` with plain arithmetic on minutes from midnight modulo 1440; no date library needed.
- [ ] **Step 4: Run** the test file, expect PASS.
- [ ] **Step 5: Commit:** `git commit -m "add run of show timing library"`.

---

### Task 4: Data-access layer and hooks

**Files:**
- Create: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts` (uses `src/test/supabaseFake.ts`)
- Create: `src/hooks/useRunOfShow.ts`
- Modify: `src/features/auth/realtimeInvalidations.ts` (add `run_of_show_sheets`, `run_of_show_rows`, `run_of_show_row_artists` → `[['run-of-show']]`)
- Modify: `src/components/shows/ShowDateDetailSheet.tsx` (pass `runOfShowRowCount` to `canHardDeleteDate`); it is the only production caller (checked 2026-12-15 with `grep -rn canHardDeleteDate src`), and `src/lib/catalog.test.ts` already changes in Task 2. Re-run that grep before starting.
- Once the caller passes the count, make `runOfShowRowCount` required in `catalog.ts` so a future caller can't forget it.

**Interfaces:**
- Consumes: Task 2 tables and RPC; Task 3 nothing.
- Produces (all take `client: SupabaseClient<Database>` first):
  - `fetchRunOfShow(client, { showDateId }): Promise<{ sheet: RunOfShowSheet; rows: (RunOfShowRow & { artistIds: string[] })[] } | null>` (rows ordered by `position`)
  - `createRunOfShowSheet(client, { showDateId }): Promise<RunOfShowSheet>`
  - `insertRunOfShowRow(client, { sheetId, afterRowId: string | null } & ({ kind: 'item'; durationSeconds: number } | { kind: 'section' | 'note' })): Promise<string>` (calls `insert_run_of_show_row`, returns the new id)
  - `updateRunOfShowRow(client, { rowId, patch: { title?: string; duration_seconds?: number } }): Promise<void>` (never sends `kind`, `cells` or `position`; a duration patch is only offered for `item` rows)
  - `setRunOfShowRowKind(client, { rowId, kind: 'item'; durationSeconds: number } | { rowId, kind: 'section' | 'note' }): Promise<void>` (calls `set_run_of_show_row_kind`)
  - `setRunOfShowCell(client, { rowId, key, value: string | null }): Promise<void>` (calls `set_run_of_show_cell`)
  - `deleteRunOfShowRow(client, { rowId }): Promise<void>`
  - `reorderRunOfShowRows(client, { sheetId, rowIds }): Promise<void>` (calls the RPC)
  - `updateRunOfShowColumn(client, { sheetId, key, patch: Partial<Omit<RunOfShowColumn, 'key'>> }): Promise<void>` and `setRunOfShowColumns(client, { sheetId, columns: RunOfShowColumn[] }): Promise<void>` with `type RunOfShowColumn = { key: string; label: string; width: number; visible: boolean }`
  - `setRowArtists(client, { rowId, artistIds }): Promise<void>` (calls `set_run_of_show_row_artists`)
  - `fetchBookedArtistsForDate(client, { showDateId }): Promise<{ artistId: string; name: string; status: 'soft_booked' | 'confirmed' }[]>`
  - `fetchRunOfShowRowCount(client, { showDateId }): Promise<number>`
  - Hooks: `useRunOfShow(showDateId)` with key `['run-of-show', 'date', showDateId]`, `useBookedArtistsForDate(showDateId)` with key `['bookings', 'run-of-show-artists', showDateId]`, and mutations that invalidate `['run-of-show']`.

- [ ] **Step 1: Write the failing tests** in `runOfShow.test.ts`: `fetchRunOfShow` returns `null` when no sheet exists and orders rows by position; `fetchBookedArtistsForDate` filters `status in ('soft_booked','confirmed')`; `setRowArtists` calls `rpc('set_run_of_show_row_artists', { p_row, p_artist_ids })`; `setRunOfShowCell` calls `rpc('set_run_of_show_cell', { p_row, p_key, p_value })` and `updateRunOfShowRow` never includes `cells` or `position` in its payload; `reorderRunOfShowRows` calls `rpc('reorder_run_of_show_rows', { p_sheet, p_row_ids })`; an error from the client is thrown, not swallowed.
- [ ] **Step 2: Run** `npx vitest run src/data/runOfShow.test.ts`, expect failures.
- [ ] **Step 3: Implement** the functions and the hooks; cast joined rows once with an explicit local interface (`as unknown as Row[]`), no `any`.
- [ ] **Step 4: Run** the tests, expect PASS; then `npx vitest run src/components/shows` to confirm the delete guard change didn't break the sheet tests.
- [ ] **Step 5: Commit:** `git commit -m "add run of show data access and hooks"`.

---

### Task 5: Open PR B

- [ ] **Step 1: Verify:** `npm run verify:fast` and `supabase test db` pass.
- [ ] **Step 2: Docs in the same PR:** add `run_of_show` to the Key decisions summary in `docs/adr/README.md` (module gate, booked definition, no stored clock times) and the new tables to the `src/data/` domains list in `CLAUDE.md`. No changelog entry (nothing user-facing yet). PR description states "No mini. No help center impact." with the reason: no screen ships in this PR.
- [ ] **Step 3: Push and open PR B.**
