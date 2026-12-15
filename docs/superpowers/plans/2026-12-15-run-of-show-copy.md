# Run of show: start from an earlier date Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship spec Phase 1 PR 4: an empty run of show offers "Start from" the latest earlier date of the same show at the same venue, a picker for any other date of the show that has a running order, and "Start blank". An editor can also replace a non-empty sheet from another date after confirming. Still dark behind the `run_of_show` entitlement.

**Architecture:** One migration adds two RPCs: `run_of_show_copy_sources` (which dates can be copied, with the one suggestion marked) and `copy_run_of_show` (columns, rows, cells and artist links in one transaction, refusing a non-empty target unless asked to replace). The frontend adds data functions and hooks, a `StartFromPanel` shown on an empty sheet, a "Replace from another date" action with a confirm dialog, and a "Copied from" line in the header. Two small editor follow-ups from PR 417 ride along.

**Tech Stack:** Supabase Postgres + pgTAP, React 18, TypeScript, react-query v5, shadcn primitives in `src/components/ui`, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (sections Copy from an earlier date, Rows and artists, Data model). Earlier plans: `2026-12-15-run-of-show-foundation.md`, `2026-12-15-run-of-show-editor.md`.

## Global Constraints

- Read `CLAUDE.md` and `docs/ui-conventions.md` before any UI work. Use primitives from `src/components/ui` (`EmptyState`, `Button`, `Popover`, `Command`, `AlertDialog`, `Dialog`, `Metric`, `Eyebrow`, `CountChip`). No raw values; `eslint/ui-conventions.js` runs at `--max-warnings 0`.
- Dates render through the existing date helpers in `src/lib/dates.ts` (`formatDateWithWeekday` or what the header already uses). Row counts use `<Metric>` or `CountChip`, never `<Token>`.
- All copy goes through `t()` in the `runOfShow` namespace, EN and DE key-for-key. German uses Du. No em or en dashes, no exclamation marks, no emoji. Domain nouns are vocabulary variables (`{{Show}}`, `{{artist}}`); runtime variables never reuse a vocabulary key name (use `showTitle`, `venueName`, `dateLabel`, `rowCount`).
- Only editors (admin, or producer with `edit_run_of_show`) see any copy control. RLS and the RPC are the real gate.
- Query keys stay under `['run-of-show', ...]`; the copy mutation busts the whole `['run-of-show']` prefix.
- Lock order in every writer is rows (ascending id), then artist links (ascending id), then the sheet. The new RPC keeps it.
- Never hand-edit existing migrations or `src/integrations/supabase/types.ts`. New RPCs not yet live go through `callPendingRpc` in `src/data/runOfShow.ts`.
- Tests import the real module; data tests use `src/test/supabaseFake.ts`; component tests use `src/test/renderWithProviders.tsx`. No `vi.mock('@/integrations/supabase/client')`, no `any`.
- No page mini, help center, Trust Center, privacy or changelog change: copying changes nobody's access, and spec PR 8 owns the rest. The PR says "No mini: lands with PR 8 (module is dark)." and "No help center impact: help lands with PR 8 (module is dark)."

## Decisions made in this plan (flagged for the owner)

1. **Which dates can be picked:** every other date of the same show in the org whose sheet has at least one row, newest first, including later dates and cancelled dates. The spec says "any earlier date" in one place and "all dates of this show that have a sheet" in another; this plan reads it as all (copying from a later, already planned date is useful when dates are planned out of order). The suggestion is still only an earlier date.
2. **"Earlier"** means a strictly earlier calendar date (`show_dates.date <`). Two dates of the same show on the same day are offered in the picker but never suggested.
3. **Venue match** is `lower(btrim(regexp_replace(venue, '\s+', ' ', 'g')))` equality, and an empty or null venue never matches (so a date without a venue gets no suggestion, only the picker).
4. **Copied artist links** are kept even when the artist is not booked on the target date (spec). The chip text changes from "No longer booked" to "Not booked on this date" (DE "An diesem Termin nicht gebucht"), because for a copied row the artist was never booked here.
5. **Provenance** ("Copied from" plus the date in the format the header already uses) shows to editors only, and only while the source sheet still exists.
6. **Replace** deletes every row of the target first, inside the same transaction. The confirm dialog says how many rows go and that it cannot be undone.

## Review Focus

1. A copy is all or nothing: a failure part way (row limit, a source row the caller cannot read, a concurrent writer) leaves the target exactly as before (pgTAP, Task 1).
2. Copy never overwrites rows silently: a target that gained rows after the panel loaded answers `run_of_show_copy_target_not_empty`, and the UI then asks to replace instead of failing with a generic toast (Tasks 1 and 4).
3. Nobody can copy from another org's sheet, from a sheet they cannot read, or into a date they cannot edit, and a producer without the right, a booked artist and a member of another org all get `42501` with nothing written (pgTAP, Task 1).
4. The suggestion is the latest strictly earlier date of the same show with the same normalized venue and at least one row; nothing else is ever marked suggested (pgTAP, Task 1).
5. The copied sheet keeps the source's columns (keys, labels, widths, visibility, order), rows (position, kind, title, duration, cells) and artist links, and records `copied_from_sheet_id` (pgTAP, Task 1).

---

### Task 1: Database: copy sources and copy RPC

**Files:**
- Create: `supabase/migrations/<UTC timestamp>_run_of_show_copy.sql` (timestamp from `date -u +%Y%m%d%H%M%S`; must sort after `20261215154053`)
- Create: `supabase/tests/run_of_show_copy.test.sql` (fixtures and `plan(n)` style from `supabase/tests/run_of_show_editor.test.sql`)

**Interfaces (produced):**
- `public.run_of_show_venue_key(p_venue text) returns text`, `immutable`, `language sql`: `lower(btrim(regexp_replace(p_venue, '\s+', ' ', 'g')))` (collapsing first so tabs and newlines are trimmed too); `''` for null or blank.
- `public.run_of_show_copy_sources(p_show_date uuid) returns table (sheet_id uuid, show_date_id uuid, date date, venue text, status text (select `sd.status::text`, the column is the `show_date_status` enum), row_count int, suggested boolean)`, `security invoker`, `stable`. Rows: every `run_of_show_sheets` of a show date with the same `show_id` and `org_id` as `p_show_date`, excluding `p_show_date` itself, with `row_count > 0`, ordered `date desc, session_1 desc nulls last, show_date_id`. `suggested` is true on exactly the first row (in that order) whose `date < target.date` and whose `run_of_show_venue_key(venue)` equals the target's and is not `''`; false everywhere else. Returns nothing when the caller cannot edit the target's org (`can_edit_run_of_show`), so readers never see the list.
- `public.copy_run_of_show(p_show_date uuid, p_source_sheet uuid, p_replace boolean default false) returns uuid` (the target sheet id), `security invoker`, `volatile`.
- Both RPCs: `revoke all ... from public, anon; grant execute ... to authenticated, service_role`. `run_of_show_venue_key` may be granted to `authenticated` (pure function).

- [ ] **Step 1: Write the failing pgTAP test.** Fixtures: one org with `run_of_show` on, a show with dates D1 (Tempodrom, 2026-01-10), D2 (" tempodrom  ", 2026-01-17), D3 (Arena, 2026-01-20), D4 (Tempodrom, 2026-02-01, the target), D5 (Tempodrom, 2026-03-01, later), D6 (Tempodrom, 2026-01-25, sheet with zero rows), a second show S2 with a Tempodrom date and sheet, and a second org with its own show and sheet. D1, D2, D3, D5 and S2's date have sheets with rows; give D2 a renamed and a hidden column, a custom width, an item, a section and a note, cells on two columns, and two artist links (one artist booked on D4, one not). Assert:
  - `run_of_show_copy_sources(D4)` as admin: returns D5, D3, D2, D1 in that order (not D4, not D6 with zero rows, not S2, not the other org), and `suggested` is true only for D2 (latest earlier, venue matches after trim, lowercase and space collapse).
  - target date with a null venue: no row is suggested. A target whose only earlier match is D6: no suggestion.
  - producer without the capability, booked artist, member of another org: `run_of_show_copy_sources` returns zero rows.
  - `copy_run_of_show(D4, D2's sheet)` as admin when D4 has no sheet: creates it, returns its id; columns equal D2's columns exactly; rows equal D2's rows on `position, kind, title, duration_seconds, cells`; both artist links are copied; `copied_from_sheet_id` = D2's sheet; D2's sheet is unchanged.
  - a source sheet of another show in the same org (S2): `run_of_show_copy_source_not_found`, nothing written (copy is same-show only, like the picker).
  - same call when D4 has an empty sheet: succeeds and keeps the existing sheet id.
  - D4 now has rows: a second copy without `p_replace` raises `run_of_show_copy_target_not_empty` (errcode `22023`) and the rows are unchanged; with `p_replace => true` the target holds exactly D1's rows afterwards.
  - source = the target's own sheet: `run_of_show_copy_same_sheet` (`22023`). Source from another org or a nonexistent id: `run_of_show_copy_source_not_found` (`22023`), nothing written.
  - producer with the capability succeeds; producer without it, a booked artist, a member of another org, and an org with the entitlement off all get `42501` and no sheet or row is created.
  - a sample org (`sample_kind` set) refuses through the existing guard (assert the error the guard raises today).
  - all or nothing: `p_replace => true` on a target with rows, with a source sheet id from another org, raises and leaves the target rows untouched (every check runs before the delete). And a failure after the delete rolls back with it: as `postgres` before switching role, add a temporary `check (...) NOT VALID` constraint on `run_of_show_rows.title` that one source title violates and the target's current titles pass (NOT VALID, because the source row already violates it); the replace copy raises and the target keeps its original rows.
- [ ] **Step 2: Run it to see it fail** the way plans 1 and 2 ran pgTAP (`supabase test db` with the local stack, or local Postgres with all migrations applied). Expected: "function run_of_show_copy_sources does not exist". If no database can be started, say so; CI's pgTAP job is then the gate.
- [ ] **Step 3: Write the migration.**
  - `copy_run_of_show` order of work: (a) look up the target's `org_id`, `show_id`; refuse `42501` unless `can_edit_run_of_show(org)`. (b) Read the source sheet joined to its show date, requiring `org_id = target org` and `show_id = target show` (RLS also applies); not found raises `run_of_show_copy_source_not_found`. (c) Ensure the target sheet with `insert ... on conflict (show_date_id) do nothing` using the source's columns as the insert value, then select its id; equal to the source id raises `run_of_show_copy_same_sheet`. (d) Lock the target's rows ascending id `for no key update`, their links ascending id `for update of ra`, then the sheet `for no key update` (same as `clear_run_of_show`). (e) If any row exists: raise `run_of_show_copy_target_not_empty` unless `p_replace`, else `delete from run_of_show_rows where sheet_id = target`. (f) `update run_of_show_sheets set columns = source.columns, copied_from_sheet_id = source.id where id = target`. (g) Read the whole source once into a `jsonb` variable before any write after step (c): `jsonb_agg(jsonb_build_object('position', ..., 'kind', ..., 'title', ..., 'duration_seconds', ..., 'cells', ..., 'artist_ids', (select coalesce(jsonb_agg(ra.artist_id), '[]') from run_of_show_row_artists ra where ra.row_id = r.id)) order by r.position)`. Under READ COMMITTED each statement takes a new snapshot and the source is deliberately not locked (locking it could deadlock two copies running in opposite directions), so reading rows and links in one statement is what keeps a concurrent reorder or insert on the source from attaching links to the wrong rows. Comment this. (h) Insert the rows from that variable with `jsonb_to_recordset` (keeping `position`, `returning id, position`), then the links from the same variable joined on `position`, `on conflict (row_id, artist_id) do nothing`. Return the target id.
  - Comment the lock order and why the checks all come before the delete.
  - Do not touch `ensure_run_of_show_sheet`.
- [ ] **Step 4: Run pgTAP again.** Expected: the new file and the three existing run of show files pass.
- [ ] **Step 5: Commit** `add run of show copy rpcs`.

### Task 2: Data layer and hooks

**Files:**
- Modify: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts`, `src/hooks/useRunOfShow.ts`, `src/lib/runOfShow/errors.ts` + `.test.ts`, `src/i18n/locales/{en,de}/runOfShow.json`
- Possibly modify: `src/integrations/supabase/types.ts` and `supabase/functions/_shared/database.types.ts` (regenerated only)

**Interfaces (produced):**
- `export interface RunOfShowCopySource { sheetId: string; showDateId: string; date: string; venue: string | null; status: string; rowCount: number; suggested: boolean }`
- `fetchRunOfShowCopySources(client, { showDateId }): Promise<RunOfShowCopySource[]>`
- `copyRunOfShow(client, { showDateId, sourceSheetId, replace }): Promise<string>`
- `fetchRunOfShowSheetDate(client, { sheetId }): Promise<{ date: string } | null>` (the source date for the provenance line; null when the sheet is gone or unreadable)
- Hooks: `useRunOfShowCopySources(showDateId | null)` (key `['run-of-show', 'copy-sources', id]`), `useRunOfShowSheetDate(sheetId | null)` (key `['run-of-show', 'sheet-date', id]`), `useCopyRunOfShow()`.
- Error keys: `errors.copyNotEmpty` (`run_of_show_copy_target_not_empty`), `errors.copySourceGone` (`run_of_show_copy_source_not_found`, `run_of_show_copy_same_sheet`).

- [ ] **Step 1: Regenerate types** if `20261215154053_run_of_show_editor.sql` is live (PR 417 merged): Supabase MCP `generate_typescript_types` (read-only) or `supabase gen types`, then `npm run sync:mirrors`. Remove `ensure_run_of_show_sheet` and the three column RPCs from `callPendingRpc` and call `client.rpc` directly. Put the two new RPCs in `PendingRpc` with the same delete-at-next-regen comment. If the regen cannot run, keep the old union and add the two new names.
- [ ] **Step 2: Write failing tests**: each data function calls the right table or RPC with the right args, maps snake_case to the interface, returns `[]`/null on empty, and throws the client error unchanged. `runOfShowErrorKey` maps the three new messages. `useCopyRunOfShow` does not toast `errors.copyNotEmpty` (the caller handles it) but toasts every other error.
- [ ] **Step 3: Implement.** `useCopyRunOfShow` is built like `useRunOfShowMutation` but skips the toast when `runOfShowErrorKey(e) === 'errors.copyNotEmpty'`. Add EN and DE strings for the new error keys.
- [ ] **Step 4: Run** `npx vitest run src/data/runOfShow.test.ts src/lib/runOfShow src/hooks src/i18n` and `npx tsc -p tsconfig.app.json --noEmit`. Expected: pass.
- [ ] **Step 5: Commit** `add run of show copy data access`.

### Task 3: Start from panel on an empty sheet

**Files:**
- Create: `src/components/runOfShow/StartFromPanel.tsx` + `.test.tsx`
- Create: `src/components/runOfShow/CopySourcePicker.tsx` (the Popover + Command list, shared with Task 4)
- Modify: `src/pages/RunOfShowPage.tsx`, `src/i18n/locales/{en,de}/runOfShow.json`

**Behaviour:**
- Shown to editors when the date has no sheet, or its sheet has zero rows. For a non-editor nothing changes.
- Row counts use i18next plurals: the variable is `count` with `_one`/`_other` keys in EN and DE (as `admin.json` does). `count` is not a vocabulary key.
- With a suggested source: a card reading "Start from {{showTitle}} at {{venueName}}, {{dateLabel}}" with its row count and a primary button "Use this". Below it "Pick another date" (opens `CopySourcePicker`, sources newest first: date, venue, row count, a "Cancelled" `StatusPill` (tone from `TONES`; reuse an existing cancelled label if one exists, else add `runOfShow:copy.cancelled`) for cancelled dates; a one-line hint says later dates are listed too) and "Start blank".
- Without a suggestion but with sources: the existing empty state text plus "Pick another date" and "Start blank".
- Without sources: exactly today's empty state (`editor.emptyTitle`, `editor.emptyBody`, `editor.startBlank`), so the e2e spec keeps working.
- "Start blank" calls `ensure` as today. When the sheet already exists with zero rows, the panel sits above the grid and has no "Start blank" (the grid's own "Add row" is there).
- Picking or "Use this" calls `copy` with `replace: false`. If it answers `errors.copyNotEmpty` (someone added rows meanwhile), open the replace confirm from Task 4 for the same source.
- Buttons are disabled while a copy or ensure is pending; the sources query loading shows a small skeleton, its error falls back to the no-sources state.

- [ ] **Step 1: Write failing component tests**: suggestion shown with the right text and count; "Use this" calls copy with the suggested sheet and `replace: false`; picker lists sources newest first and copies the picked one; no-sources state is today's empty state; non-editor sees no copy control; a `copyNotEmpty` answer opens the confirm.
- [ ] **Step 2: Implement** and wire it into `RunOfShowPage` (no sheet, or `rows.length === 0`, and `canEdit`).
- [ ] **Step 3: Run** the component tests, `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, and `npx vitest run src/i18n`. Expected: pass.
- [ ] **Step 4: Commit** `offer start from an earlier date on an empty run of show`.

### Task 4: Replace from another date, provenance and chip copy

**Files:**
- Create: `src/components/runOfShow/ReplaceFromDateDialog.tsx` + `.test.tsx`
- Modify: `src/components/runOfShow/RunOfShowHeader.tsx` (+ its test if present), `RunOfShowTab.test.tsx`, `RowArtistsCell.test.tsx`, `src/pages/RunOfShowPage.tsx`, `src/i18n/locales/{en,de}/runOfShow.json`

**Behaviour:**
- Editors with a non-empty sheet get a "Replace from another date" button in the header actions. It opens `CopySourcePicker`; picking a source opens an `AlertDialog`: "Replace this running order?" / "All {{count}} rows of this date (plural keys) are replaced by the ones from {{dateLabel}}. This cannot be undone." / "Replace" (destructive) and "Cancel". Confirm calls `copy` with `replace: true`.
- The header shows "Copied from {{dateLabel}}" for editors when `sheet.copied_from_sheet_id` is set and `useRunOfShowSheetDate` returns a date.
- `artists.noLongerBooked` becomes "Not booked on this date" / "An diesem Termin nicht gebucht"; keep the key name. Update the assertions in `RunOfShowTab.test.tsx` and `RowArtistsCell.test.tsx`.
- `RunOfShowHeader` gets two new props: `copiedFromLabel?: string` and `extraActions?: ReactNode`; its actions slot wraps the session switch and the extra actions in one flex container.

- [ ] **Step 1: Write failing tests**: replace flow calls copy with `replace: true` only after confirming; cancel calls nothing; the dialog shows the current row count; provenance line appears only with a resolved date and only for editors.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** the touched tests, lint, typecheck, `npx vitest run src/i18n`.
- [ ] **Step 4: Commit** `replace a run of show from another date`.

### Task 5: Editor follow-ups from PR 417

**Files:** `src/components/runOfShow/RunOfShowGrid.tsx` (and `GridRow.tsx`/`RowMenu.tsx` as needed), `src/hooks/useRunOfShow.ts`, `src/lib/runOfShow/errors.ts`, their tests, `src/i18n/locales/{en,de}/runOfShow.json`

- [ ] **Step 1: Row deleted by another editor.** Today an edit on a row someone else just deleted toasts "forbidden". Write a failing hook or grid test: a row mutation fails with `run_of_show_forbidden`, the refetched sheet no longer has the row, the toast is `errors.rowGone` ("Someone else deleted this row." / "Jemand anderes hat diese Zeile gelöscht."). When the row is still there, the toast stays `errors.forbidden`. Only the cell, duration and kind RPCs can fail this way (title edits and deletes are PostgREST calls that succeed on zero rows), so scope the test to those. Implement in the grid's `onError` for those mutations (the generic hook only knows the row id): `await qc.refetchQueries({ queryKey: ['run-of-show', 'date', showDateId] })`, check the cache for the row id, then toast. Those three mutations then pass an option to skip the generic toast.
- [ ] **Step 2: Kind switch keeps the duration.** Switching item to section (or note) and back resets the duration to 5:00. Write a failing grid test, then remember the last item duration per row id in the grid (a `useRef` map, this session only) and pass it on the switch back, falling back to `RUN_OF_SHOW_LIMITS.defaultItemSeconds`.
- [ ] **Step 3: Run** the touched tests, lint, typecheck.
- [ ] **Step 4: Commit** `keep duration on kind switch and explain deleted rows`.

### Task 6: End-to-end and PR

**Files:** `e2e/run-of-show.spec.ts`, `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (only to record decisions 1 to 6 above under Copy from an earlier date)

- [ ] **Step 1: Extend the e2e spec** with a new test that seeds its own dates through the admin client (the booking fixture's date has no venue, and the first test leaves rows on it): an empty target date and a source date of the same show one week earlier, both at the same venue, the source with a two-row sheet. Open the target's editor, see the suggestion, "Use this", and see both copied titles. `afterAll` deletes the rows of every seeded sheet before the dates and checks those deletes for errors (`cleanupBookingFixture` ignores delete errors, so a leftover row would fail silently).
- [ ] **Step 2: Run** `npm run verify:fast`. Run the e2e spec if the local stack is available; otherwise say so (CI runs it).
- [ ] **Step 3: Update the spec** with the six decisions and the real signature `copy_run_of_show(p_show_date, p_source_sheet, p_replace default false)` (same show only), then push and open the PR with "No mini" and "No help center impact" lines and the decisions list for the owner.
