# Run of show version history (C1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editors can open a History panel on the run of show page, preview any earlier state of the sheet read only, save a named version, and restore an earlier state, with every restore undoable.

**Architecture:** One migration adds `run_of_show_versions` (sessions, checkpoints, named versions) plus two side tables, a shared snapshot builder and diff in SQL, and a session hook called from the existing `trg_touch_sheet` triggers and a new sheet trigger, so every write path (RPCs and plain table writes) opens a session before its change lands. Four editor-only RPCs list, preview, save and restore. The page gets a History button, a side panel, a read-only preview with a banner, and two dialogs, matching card 1 of the approved mockup.

**Tech Stack:** Postgres (plpgsql, pg_cron, pgTAP), React 18 + TanStack Query v5, react-i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`, section "Library > Version history" (on main; PR 428 merged). Roadmap: `docs/superpowers/plans/2026-12-16-run-of-show-phase-2-roadmap.md`, row C1. Mockup: card 1 of https://claude.ai/artifact/5tMBGfDJTnqkUNn89PVUnM (approved by Stefan 2026-12-16).

**Build gate:** starts after A1 merges. A0 adds `run_of_show_rows.timed`; A1 adds `run_of_show_sheets.builtin_columns` and `column_order`; B1 adds `run_of_show_sheets.live_notes_column`. If B1 has not merged when C1 builds, leave `live_notes_column` out and tell the B thread to add it to `run_of_show_snapshot` and restore in B1. Before Task 1, read the merged A0/A1 migrations and use their exact column names; if a name differs from this plan, the merged code wins and the plan's names are updated in the same commit.

## Global Constraints

- Ships dark: everything sits behind `run_of_show` through `can_edit_run_of_show(org)` (entitlement + admin, or producer with `producer_can_edit_run_of_show`).
- Every new org-scoped table: own `org_id` derived from its parent by trigger, RLS on, explicit policies, RESTRICTIVE `org_isolation`, `zz_sample_readonly_guard`, all in the same migration.
- Migration created with `supabase migration new run_of_show_history`; never applied by hand.
- Lock order stays rows (ascending id), then row artist links, then the sheet. Row locks `for no key update`.
- Copy through `t()` in the `runOfShow` namespace, EN and DE key for key, Du-form, vocabulary variables, no em or en dashes, no exclamation marks, no emoji.
- The UI never says "session": that word already means a show's performance (`editor.session`). Use "edits", "version", "checkpoint".
- `docs/ui-conventions.md`: primitives first, no raw values, times are `<Metric>`, no `<Token>` anywhere here.
- Every new function is `security definer set search_path = public, pg_temp`; the internal ones (`run_of_show_snapshot`, `run_of_show_open_session`, `run_of_show_write_point`, the trigger functions) are revoked from public, anon and authenticated. They run inside SECURITY DEFINER triggers, so the editing user never needs execute on them.
- Retention (spec): sessions 90 days after their last edit; checkpoints and named versions as long as the sheet exists.
- Only editors see history. Artists and share links never do; `run-of-show-view` is not touched.

## Decisions this plan makes (list them in the PR body)

1. The session hook runs in triggers, not only in RPCs, because title edits and row deletes are plain table writes (`updateRunOfShowRow`, `deleteRunOfShowRow`). It is the spec's "shared step that runs before the change is applied": a BEFORE trigger sees the sheet without the current change.
2. Writes with no JWT subject (service role: demo seed, sample reseed, cron) open no session.
3. Any checkpoint or named version ends the open session, and the rest of that transaction opens none (a transaction-local switch), so a copy or restore is one clean checkpoint, not a checkpoint plus a session with the same snapshot.
4. Checkpoints are also written before "Clear" (`clear_run_of_show`), not only before Start from or replace and restore.
5. Who edited is a side table `run_of_show_version_editors` with a foreign key to `auth.users` (cascade), not a uuid array, so account deletion cleans it without code.
6. Checkpoints carry a machine `reason` (`before_copy`, `before_clear`, `before_restore`; B1 adds `before_live`, C2 `before_template`, C3 `before_import`) and `meta jsonb`; `label` is only the typed name of a named version (1 to 80 characters).
7. Prune runs in the database (pg_cron, like `prune-public-link-throttle`), not as an edge function.
8. Restore keeps the snapshot's row ids, so a row's identity survives an undo.
9. `run_of_show_is_live(p_sheet)` ships as a stub returning false; B1 replaces its body. Restore already calls it.
10. The list shows the newest 200 entries, with a "Showing the latest 200" note when it is cut.
11. The pause switch (`showflow.ros_history_paused`) holds one sheet id and is set only by `run_of_show_write_point`. PostgREST gives clients no way to set it, so history is complete for edits made through the app; a direct database connection could skip it. History is an undo aid, not an audit log.

## Review Focus

- A first edit that is a plain `UPDATE ... set title` or a row `DELETE` (no RPC): the session snapshot must not contain that edit. Test in Task 1.
- Two editors in the same 10 minutes: one entry, both listed; one editor 11 minutes later: a new entry, and the earlier entry's summary is filled. Test in Task 1.
- Restoring a session entry whose successor is the newest state: "after" must be the successor's snapshot, and restoring the newest session must refuse (`run_of_show_version_is_current`), never silently no-op. Test in Task 2.
- An artist deleted after a version was taken: snapshots no longer hold the id, except after a bulk delete (`delete_org`, `wipe_demo_org`), where preview and restore drop ids that no longer resolve. Both paths tested in Tasks 2 and 3.
- Preview while someone else keeps editing: the preview must stay on the chosen version (the query is keyed by version id, not by sheet `updated_at`), while the list refreshes. Test in Task 5.

---

### Task 1: Versions schema, snapshot, diff and the session hook

**Files:**
- Create: `supabase/migrations/<ts>_run_of_show_history.sql`
- Create: `supabase/tests/run_of_show_history.test.sql`

**Interfaces:**
- Produces (SQL):
  - Table `run_of_show_versions(id uuid pk, org_id uuid not null, sheet_id uuid not null references run_of_show_sheets on delete cascade, kind text check in ('session','checkpoint','named'), label text null check (label is null or char_length(btrim(label)) between 1 and 80), reason text null, meta jsonb not null default '{}', summary jsonb null, snapshot jsonb not null, created_by uuid null references auth.users on delete set null default auth.uid(), created_at timestamptz default now(), last_edit_at timestamptz default now(), ended boolean not null default false)`; check `(kind = 'named') = (label is not null)` and `(kind = 'checkpoint') = (reason is not null)`. Index `(sheet_id, created_at desc)`.
  - Table `run_of_show_version_editors(version_id uuid references run_of_show_versions on delete cascade, user_id uuid references auth.users on delete cascade, org_id uuid not null, primary key (version_id, user_id))`.
  - Table `run_of_show_version_artists(version_id uuid references run_of_show_versions on delete cascade, artist_id uuid not null (no FK, see Task 3), org_id uuid not null, primary key (version_id, artist_id))`, index on `artist_id`.
  - `run_of_show_snapshot(p_sheet uuid) returns jsonb` (stable, security definer, revoked from public/anon/authenticated): `{columns, builtin_columns, column_order, live_notes_column, rows: [{id, position, kind, title, duration_seconds, timed, cells, artist_ids}]}`, rows by position, `artist_ids` sorted.
  - `run_of_show_snapshot_diff(a jsonb, b jsonb) returns jsonb` (immutable): `{rows_added, rows_removed, rows_moved, titles, lengths, kinds, timed, artists, cells: {<column key>: n}, columns_added, columns_removed, columns_renamed, renamed: [new labels, max 3], moved: [titles, max 3]}`; zero counts and empty arrays omitted. Rows match by id; "moved" means relative order changed (compare the order of rows present in both).
  - `run_of_show_open_session(p_sheet uuid) returns void` (security definer, revoked): no-op when `auth.uid()` is null or `current_setting('showflow.ros_history_paused', true) = p_sheet::text`. Otherwise finds the newest version of the sheet; if it is a session, not `ended`, with `last_edit_at > now() - interval '10 minutes'`, it sets `last_edit_at = now()` (skipped when already `now()`) and inserts the editor `on conflict do nothing`. Else it fills the previous newest session's `summary` (diff of its snapshot vs the new snapshot, only when null), marks it ended, and inserts a new session with `run_of_show_snapshot(p_sheet)`, the editor row and `run_of_show_version_artists` rows.
  - `run_of_show_write_point(p_sheet uuid, p_kind text, p_reason text, p_label text, p_meta jsonb) returns uuid` (security definer, revoked): ends the open session (filling its summary from the new snapshot), inserts the checkpoint or named version with its artist rows, then `set_config('showflow.ros_history_paused', p_sheet::text, true)`.
  - `run_of_show_is_live(p_sheet uuid) returns boolean` stub, `select false`, revoked from public/anon, granted to authenticated.
  - Hooks: `run_of_show_rows_touch_sheet()` and `run_of_show_row_artists_touch_sheet()` call `run_of_show_open_session(v_sheet)` right after their sheet lock (redefine each from its latest migration, verbatim plus that one line). New `BEFORE UPDATE OF columns, builtin_columns, column_order, live_notes_column ON run_of_show_sheets` trigger `trg_run_of_show_history` that calls it when any of them is distinct from old.
- RLS: select on all three tables `using (public.can_edit_run_of_show(org_id))`; no insert, update or delete policies; RESTRICTIVE `org_isolation`; `zz_sample_readonly_guard` on all three; `org_id` derived by trigger from the sheet (versions) or version (side tables), reparent raises like the existing `derive_org_id_for_run_of_show_*`.

- [ ] **Step 1: Write the failing pgTAP tests** in `run_of_show_history.test.sql` (fixture: org with `run_of_show` on, admin A, admin B, producer without capability, booked artist, second org; follow `run_of_show_editor.test.sql` for setup and `set local role authenticated` + `request.jwt.claims`):
  - first edit as A by plain `update run_of_show_rows set title = 'X'`: one `session` version; its snapshot's row title is the old title; editors = {A}.
  - first edit as a row `delete`: snapshot still contains the deleted row.
  - first edit via `update_run_of_show_column` (rename): snapshot holds the old label.
  - A edits again, then B edits: still one version, editors = {A, B}.
  - set that version's `last_edit_at` to `now() - interval '11 minutes'` (as postgres), edit as A: two versions; the first now has `ended` and a non-null `summary` with `titles = 1` (or what the edits did).
  - an edit with no JWT subject (`reset role`, claims cleared) adds no version.
  - `run_of_show_snapshot_diff` on hand-made snapshots: one added row, one removed, one moved, one length change, two cells in `audio`, one renamed column give exactly those counts and `renamed = ["Sound"]`.
  - RLS: A sees the rows of all three tables; the producer without the capability, the booked artist, anon and an admin of the second org see 0 rows; `insert`, `update`, `delete` as A on `run_of_show_versions` fail with 42501.
  - `run_of_show_is_live` returns false.
- [ ] **Step 2: Run them to see them fail**

Run: `supabase test db` (or the Docker-free pgTAP setup in project memory: PG16 + `postgresql-16-pgtap` + Supabase stand-ins)
Expected: FAIL, `relation "run_of_show_versions" does not exist`.

- [ ] **Step 3: Write the migration** with the tables, policies, guards, functions and trigger wiring above. Header comment states the lock order and why the hook runs after the sheet lock (it serializes session creation per sheet, so two editors never open two sessions).
- [ ] **Step 4: Run the tests to see them pass**, plus `supabase/tests/run_of_show_*.test.sql` and `sample_readonly_guard.test.sql`. Expected: all PASS.
- [ ] **Step 5: Commit** `git commit -m "add run of show version sessions"`

### Task 2: Save, list, preview and restore RPCs; checkpoints on copy and clear

**Files:**
- Modify: `supabase/migrations/<ts>_run_of_show_history.sql`
- Modify: `supabase/tests/run_of_show_history.test.sql`

**Interfaces:**
- Consumes: Task 1 functions.
- Produces (all security definer, granted to authenticated, each raising `run_of_show_forbidden` 42501 unless `can_edit_run_of_show(org)`):
  - `save_run_of_show_version(p_sheet uuid, p_label text) returns uuid`: trims; empty or over 80 raises `run_of_show_version_label` (22023). Takes the sheet lock (no row writes, so sheet only is safe).
  - `list_run_of_show_versions(p_sheet uuid) returns table(id uuid, kind text, label text, reason text, meta jsonb, summary jsonb, created_at timestamptz, last_edit_at timestamptz, created_by_name text, editor_names text[], has_after boolean)`: newest first, limit 200. `summary` for the newest session is computed on read against `run_of_show_snapshot(p_sheet)` (not stored). `has_after` is false for the newest entry when it is a session, and for any newest entry whose snapshot equals the current sheet (a named version with nothing after it). Names come from the same source `list_org_members` uses; a missing profile gives null and the UI shows "Someone".
  - `get_run_of_show_version_state(p_version uuid) returns jsonb`: `{snapshot, artist_names: [{id, name}]}` where snapshot is the successor's snapshot for a session and the version's own otherwise; null when `has_after` would be false. Artist ids that no longer resolve to an artist of the org are dropped from the returned snapshot.
  - `restore_run_of_show_version(p_version uuid) returns void`: takes the locks first, then resolves the target under them (so a concurrent edit cannot change which entry is newest between the check and the write): `run_of_show_version_is_current` (P0001) when the target is null or equals `run_of_show_snapshot(sheet)`, `run_of_show_live` (P0001) when `run_of_show_is_live(sheet)`. Locks: every row of the sheet (`order by id for no key update`), then their links, then the sheet; `run_of_show_write_point(sheet, 'checkpoint', 'before_restore', null, jsonb_build_object('version_id', p_version, 'at', <target entry time>))`; delete the rows; set `columns`, `builtin_columns`, `column_order`, `live_notes_column` from the snapshot (a `live_notes_column` key no longer among the columns becomes null); insert the rows with their snapshot ids and positions; insert links only for artist ids of the same org that still exist.
  - `copy_run_of_show` and `clear_run_of_show` redefined verbatim from their latest migration plus one `run_of_show_write_point` call after their locks and before the first write: reasons `before_copy` (meta `{source_sheet_id, source_date}`) and `before_clear`; `clear` skips the checkpoint when the sheet has no rows.

- [ ] **Step 1: Write the failing tests:**
  - `save_run_of_show_version(sheet, '  Final for dress  ')` gives a `named` version with label `Final for dress`, ends the open session; `''` and 81 characters raise `run_of_show_version_label`.
  - list order newest first; the newest session has `has_after = false` and a computed summary; older ones `true`.
  - make three entries (session S1, named N, session S2 newest): `get_run_of_show_version_state(S1)` equals N's snapshot; `(N)` equals N's own; `(S2)` is null.
  - restore S1 after changing a title, a length, `timed`, a cell, a column label, the column order and a link: every one of those is back, row ids and positions match the snapshot, a `before_restore` checkpoint exists whose snapshot is the pre-restore state, and no new session was opened in that transaction.
  - restore S2 raises `run_of_show_version_is_current`; so does restoring a named version saved last with no edit after it; with `run_of_show_is_live` replaced to return true inside the test transaction, restore raises `run_of_show_live`.
  - `copy_run_of_show(..., p_replace => true)` and `clear_run_of_show` each leave one checkpoint with the right reason and no session from the same transaction.
  - a version state whose snapshot links an artist removed with `showflow.bulk_delete = 'on'`: `get_run_of_show_version_state` omits the id and restore inserts no link for it.
  - producer without capability and the booked artist get 42501 from all four RPCs; an admin of the second org gets 42501 for the first org's sheet and version.
- [ ] **Step 2: Run, expect FAIL** (`function save_run_of_show_version does not exist`).
- [ ] **Step 3: Implement** the four RPCs and the two redefinitions.
- [ ] **Step 4: Run, expect PASS**, plus `run_of_show_copy.test.sql` and `run_of_show_editor.test.sql` unchanged and passing.
- [ ] **Step 5: Commit** `git commit -m "add run of show save, preview and restore"`

### Task 3: Personal data, prune job, Trust, privacy and system map

**Files:**
- Modify: `supabase/migrations/<ts>_run_of_show_history.sql`, `supabase/tests/run_of_show_history.test.sql`
- Modify: `docs/legal/privacy-policy.en.md`, `docs/legal/privacy-policy.de.md`, `src/lib/trust/facts.ts`, `docs/system-map.md`, `src/data/systemMap.ts`

**Interfaces:**
- Produces:
  - `scrub_run_of_show_version_artist()` AFTER DELETE trigger on `artists`: skipped when `showflow.bulk_delete = 'on'`; for each version in `run_of_show_version_artists` with `artist_id = old.id`, removes the id from every row's `artist_ids` in `snapshot`, then deletes those side rows.
  - `_anonymize_user_data(p_user)` redefined verbatim from `20260811103008_org_member_removals.sql` plus `update run_of_show_versions set created_by = null where created_by = p_user` and `delete from run_of_show_version_editors where user_id = p_user`.
  - For both redefinitions: `grep -l` every migration for the function name and copy the newest one; after the migration runs, diff `pg_get_functiondef` before and after and check the only change is the added lines (note the diff in the PR).
  - `export_my_data()` redefined verbatim from its latest migration plus a `run_of_show_versions` key: `[{id, kind, label, created_at}]` for versions with `created_by = auth.uid()` (no snapshots).
  - pg_cron job `prune-run-of-show-versions`, `23 3 * * *`, body `delete from public.run_of_show_versions where kind = 'session' and last_edit_at < now() - interval '90 days'`, idempotent unschedule first as in `20261215195141_run_of_show_share_links.sql`.

- [ ] **Step 1: Write the failing tests:**
  - delete an artist linked in two versions' snapshots: neither snapshot contains the id, the side rows are gone; with `showflow.bulk_delete = 'on'` the trigger does nothing and the stale id stays in the snapshot (filtered on read, Task 2).
  - `_anonymize_user_data(A)`: A's named version has `created_by` null, A has no editor rows.
  - `export_my_data()` as A lists A's named version without a `snapshot` key.
  - prune body on a fixture of sessions at 100, 95 and 10 days plus a 200-day checkpoint and named version: only the two old sessions go, and every remaining session older than the newest entry still has a successor.
  - `cron.job` has `prune-run-of-show-versions` (skip when the stand-in has no cron schema, as other tests do).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the SQL above.
- [ ] **Step 4: Docs.** Privacy 3.8 (EN, DE): editors' edit history of a sheet (who edited, when, and the sheet's earlier content) is kept to undo changes, including any name an editor gives a saved version. Section 7 retention bullet: edit history 90 days after the last edit; checkpoints and named versions while the sheet exists; deleted with the sheet, date or organisation. Trust `facts.ts`: retention row with the same values and a code comment naming the migration and cron job; visibility row "Run of show history": admins and Production Team with the right read it, artists and link holders never. `docs/system-map.md` cron table row and the in-database exceptions list (now five jobs) plus `src/data/systemMap.ts` node, both naming `prune-run-of-show-versions`.
- [ ] **Step 5: Run** pgTAP for this file, `npx vitest run src/lib/trust docs`-adjacent tests (`facts.privacy.test.ts`, `capabilityInventory.test.ts`, systemMap tests), `npm run sync:mirrors:check` (Trust JSON). Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "keep run of show history private and pruned"`

### Task 4: Data layer, hooks and pure helpers

**Files:**
- Modify: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts`, `src/hooks/useRunOfShow.ts`, `src/lib/runOfShow/errors.ts`
- Create: `src/lib/runOfShow/history.ts`, `src/lib/runOfShow/history.test.ts`

**Interfaces:**
- Produces:
  - `type RunOfShowVersionKind = 'session' | 'checkpoint' | 'named'`
  - `interface RunOfShowVersionSummary { rows_added?: number; rows_removed?: number; rows_moved?: number; titles?: number; lengths?: number; kinds?: number; timed?: number; artists?: number; cells?: Record<string, number>; columns_added?: number; columns_removed?: number; columns_renamed?: number; renamed?: string[]; moved?: string[] }`
  - `interface RunOfShowVersion { id; kind; label: string | null; reason: string | null; meta: Record<string, unknown>; summary: RunOfShowVersionSummary | null; createdAt: string; lastEditAt: string; createdByName: string | null; editorNames: (string | null)[]; hasAfter: boolean }`
  - `interface RunOfShowVersionState { snapshot: { columns: RunOfShowColumn[]; builtin_columns: <A1 type>; column_order: string[]; rows: RunOfShowRowWithArtists[] }; artistNames: { id: string; name: string }[] }`
  - `fetchRunOfShowVersions(client, { sheetId }): Promise<RunOfShowVersion[]>`, `fetchRunOfShowVersionState(client, { versionId }): Promise<RunOfShowVersionState | null>`, `saveRunOfShowVersion(client, { sheetId, label }): Promise<string>`, `restoreRunOfShowVersion(client, { versionId }): Promise<void>` (through `callPendingRpc` until types are regenerated; add the four names to its union).
  - Hooks in `useRunOfShow.ts`: `useRunOfShowVersions(sheetId: string | null, refreshKey: string | undefined)` key `['run-of-show','versions',sheetId,refreshKey]`; `useRunOfShowVersionState(versionId: string | null)` key `['run-of-show','version-state',versionId]`, `staleTime: Infinity`; `useSaveRunOfShowVersion()`, `useRestoreRunOfShowVersion()` both invalidating `['run-of-show']` and toasting through `runOfShowErrorKey`.
  - `history.ts`: `groupVersionsByDay(versions, now: Date, lang): { dayLabel: 'today' | 'yesterday' | string; items: RunOfShowVersion[] }[]` (Berlin-agnostic: the browser's local day, like the rest of the page); `summaryClauses(summary, columns): { key: string; values: Record<string, string | number> }[]` returning at most two clauses, biggest count first, each a `runOfShow:history.summary.*` key; `checkpointReasonKey(reason): string` mapping the six reasons to `history.reason.*` and unknown ones to `history.reason.other`.
  - `errors.ts`: map `run_of_show_version_is_current` to `errors.versionIsCurrent`, `run_of_show_live` to `errors.versionLive`, `run_of_show_version_label` to `errors.versionLabel`.

- [ ] **Step 1: Write failing tests:** data functions with `src/test/supabaseFake.ts` (RPC name and argument mapping, snake to camel, error rethrow); `history.test.ts`: grouping across midnight; `summaryClauses({ lengths: 3, rows_added: 2, titles: 1 })` gives `lengths` then `rowsAdded`; cells use the column's current label and fall back to the key when the column is gone; `renamed` produces one clause with the first label; empty summary gives `[]`; `checkpointReasonKey('before_copy')` and an unknown reason; `runOfShowErrorKey` for the three new codes.
- [ ] **Step 2: Run** `npx vitest run src/data/runOfShow.test.ts src/lib/runOfShow/history.test.ts src/lib/runOfShow/errors.test.ts`, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run again, expect PASS.**
- [ ] **Step 5: Commit** `git commit -m "add run of show history data layer"`

### Task 5: History panel, preview, save and restore UI

**Files:**
- Create: `src/components/runOfShow/history/HistoryPanel.tsx`, `HistoryEntry.tsx`, `HistoryPreviewBanner.tsx`, `SaveVersionDialog.tsx`, `RestoreVersionDialog.tsx`, and a test file for each of the panel, banner and both dialogs
- Modify: `src/pages/RunOfShowPage.tsx` (+ its test), `src/i18n/locales/en/runOfShow.json`, `src/i18n/locales/de/runOfShow.json`, `src/lib/help/items.ts`

**Interfaces:**
- Consumes: Task 4 hooks and helpers; `RunOfShowReadTable` and `buildRunOfShowView` for the preview (feed them the snapshot's rows, columns and the returned artist names; after A1 the read table also takes builtin columns and order).
- Produces: `HistoryPanel({ sheetId, columns, refreshKey, selectedId, onSelect, onSave })`, `HistoryPreviewBanner({ version, onBack, onRestore })`.

Layout and copy follow mockup card 1 exactly:
- Header button "History" (outline `Button`, pressed state while open) in `extraActions`, editors only, after Export.
- While open, the page body is a two-column grid (`lg:` breakpoint): sheet on the left, panel on the right with a top bar "History" + "Save version"; below `lg` the panel stacks under the sheet. The panel is a list of day groups (`Eyebrow` "Today", "Yesterday", else the weekday date) and entries as buttons with `aria-pressed`.
- Entry: avatar (initials from the first editor, a checkpoint icon for checkpoints, a star icon for named, all lucide, `StatusDot`-free), title and one muted line. Edits: title "{{name}} · {{time}}" (two editors: "{{name}} and {{other}}"; more: "{{name}} and {{count}} others"), line from `summaryClauses`. Named: title = label, line "Saved by {{name}} · {{time}}". Checkpoint: title "Checkpoint · {{time}}", line from the reason ("Before Start from {{date}}", "Before clearing", "Before restoring the {{time}} version").
- Selecting an entry with `hasAfter` shows the banner "Viewing the {{time}} version. Read only." with "Back to now" and "Restore this version", and swaps the grid for a read-only `RunOfShowReadTable` of that state. The newest edits entry shows "This is the sheet as it is now." and no restore button. Back to now and closing the panel clear the selection.
- Restore dialog (`AlertDialog`): title "Restore the {{time}} version?", body "The sheet goes back to how it looked then, rows, lengths, columns and {{artist}} links included. What it looks like now is saved as a checkpoint first, so you can undo this from History.", buttons Cancel / Restore. On success: toast "Version restored", selection cleared.
- Save dialog (`Dialog` + `Input`, label "Name", placeholder "For example Final for dress rehearsal", 80 max, Save disabled when blank). Toast "Version saved".
- When the list returns 200 entries, a muted line under it: "Showing the latest 200".
- Loading `Skeleton`, error `Alert variant="destructive"`, empty `EmptyState` "No history yet" / "Edits show up here a moment after you make them."
- German strings in Du-form, same keys.
- Help: one producer item at the next free `P4.*` id, surface "Run of show · History", EN + DE, explaining preview, save and restore and that edits are kept 90 days; plus "No mini change" in the PR (the page mini already covers editing).

- [ ] **Step 1: Write failing component tests** (`renderWithProviders`, fake client): panel groups and renders the three entry kinds with the copy above; selecting an entry calls `onSelect`; the banner shows restore only when `hasAfter`; the restore dialog calls the mutation with the version id and closes; the save dialog trims, blocks blank, and caps at 80; page test: History button only for editors, preview swaps the grid for the read table and back, and a sheet `updated_at` change while previewing refetches the list but keeps the preview's rows (Review Focus).
- [ ] **Step 2: Run them**, expect FAIL.
- [ ] **Step 3: Implement** the components, page wiring, both locale files and the help item.
- [ ] **Step 4: Run** the new tests plus `src/i18n` (key parity, copy lint, vocabulary lint) and `src/lib/help` tests, expect PASS.
- [ ] **Step 5: Commit** `git commit -m "add run of show history panel"`

### Task 6: Verify and open the PR

- [ ] **Step 1:** `npm run verify:fast` and every `supabase/tests/run_of_show_*.test.sql` plus `sample_readonly_guard.test.sql`. Expected: all green.
- [ ] **Step 2:** Visual check with Playwright against the dev server (or the component in a harness when no local stack): panel open, preview banner, restore dialog, at 1280 and 390 px. Compare with mockup card 1.
- [ ] **Step 3:** Push, open the PR (template headings; run of show public link item: "No public link impact: history is editor only and `run-of-show-view` is unchanged"), list the ten decisions above and anything else decided while building, "No mini change" with the reason, and the help id.
