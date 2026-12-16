# Run of show templates and segments (C2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editors can save a run of show as an org-wide template, start a new sheet from a template, keep reusable segments (short blocks of rows) in a library and drop a segment below any row. Admins and editors manage both in Settings > Run of show > Library.

**Architecture:** One migration adds `run_of_show_templates` and `run_of_show_segments` (org-scoped, written only through SECURITY DEFINER RPCs), two provenance columns (`run_of_show_sheets.copied_from_template_id`, `run_of_show_rows.source_segment_id`), a trigger that clears the segment tag on edit, and seven RPCs. Applying a template mirrors `copy_run_of_show` and writes a `before_template` checkpoint through `run_of_show_checkpoint`. The UI follows cards 2 and 3 of the approved mockup: a three-way Start from, a Save as template dialog, a Library side sheet opened from the row menu, a "From library" tag, and a Library card in Settings with Templates and Segments tabs.

**Tech Stack:** Postgres (plpgsql, pgTAP), React 18 + TanStack Query v5, react-i18next, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`, sections "Library > Templates" and "Library > Segments". Roadmap row C2. Mockup: cards 2 and 3 of https://claude.ai/artifact/5tMBGfDJTnqkUNn89PVUnM (approved by Stefan 2026-12-16).

**Build gate:** stacked on C1 (PR 435, branch `claude/project-thread-fi1e4u`) until it merges; needs `run_of_show_checkpoint` and `run_of_show_snapshot`.

## Approval gate (not built until Stefan approves a mockup)

The approved cards do not show two interactions. Both get their data layer in this PR; their UI waits for an approved mockup and lands in this PR if approved in time, otherwise in a follow-up:

1. **Selecting rows for "Save as segment".** The grid has no multi-select today. `save_run_of_show_segment(p_sheet, p_row_ids, p_name)` ships; the selection UI does not. Until it ships, the library is filled only by that RPC (nothing in the UI), so the "From the library" panel shows an empty state that explains how segments get there.
2. **Marking a template as the default for a show.** `default_show_id` and `set_run_of_show_template_default` ship; Start from already prefers the default template for this show. The control that sets it waits.

## Global Constraints

- Ships dark: every read and write sits behind `can_edit_run_of_show(org)` (run_of_show entitlement + admin, or producer with `producer_can_edit_run_of_show`). Artists, share links and the public view never see templates or segments.
- Every new org-scoped table: own `org_id`, RLS on, explicit SELECT policy for editors, no write grant to `authenticated` (RPCs only), RESTRICTIVE `org_isolation`, `zz_sample_readonly_guard`, all in the same migration.
- Lock order stays rows (ascending id), then row artist links, then the sheet.
- The 300-row bound per sheet and the existing row, title and cell checks still bind: templates and segments store rows in the same shape and are validated on save with the same functions (`run_of_show_columns_valid`, `run_of_show_cells_valid`, title length, duration range, kind and duration pairing).
- No artist links in templates or segments, ever (spec).
- Copy through `t()` in `runOfShow` and `settingsRunOfShow`, EN and DE key for key, Du-form, vocabulary variables (`{{show}}`), no em or en dashes, no exclamation marks, no emoji.
- `docs/ui-conventions.md`: primitives first (`Dialog`, `Sheet`, `Tabs`, `Card`, `EmptyState`, `Metric`, `Badge`/`StatusPill`), no raw values, lengths and counts are `<Metric>`.

## Decisions this plan makes (list them in the PR body)

1. Templates and segments are written only through RPCs (SECURITY DEFINER, right checked inside), like version history. Editors read them through RLS.
2. Limits: 50 templates per org (spec), 100 segments per org (my call, spec is silent), 30 rows per segment (spec), 300 rows per template (the sheet limit). Name 1 to 80 characters, unique per org ignoring case; description up to 280 characters.
3. A template stores department columns, built-in column settings, column order and rows (position, kind, title, length, timed, cells). Applying it replaces all of those on the target, like Start from an earlier date.
4. `copied_from_template_id` and `copied_from_sheet_id` are mutually exclusive: a trigger on `run_of_show_sheets` clears one when the other is set, so a later Start from a date drops the template link without redefining `copy_run_of_show` (B1 also redefines it). Clearing a sheet keeps the link; "Used on" counts only sheets that still have rows.
5. `before_template` checkpoint meta is built in `run_of_show_checkpoint` from the template id passed as its third argument: `{template_id, template_name}`. The parameter keeps its name `p_source_sheet` (Postgres cannot rename an input parameter with CREATE OR REPLACE); the comment says it is the template id for this reason.
6. Segment rows carry `source_segment_id`; a BEFORE UPDATE trigger clears it when the title, kind, length, timed or any cell changes. Moving a row keeps the tag. Deleting a segment sets the tag to null on every row (FK `on delete set null`). Copies from a date or a template do not carry the tag.
7. Inserting a segment is one RPC that shifts later rows by the segment's length in one statement (the position key is deferrable) and refuses the whole insert if the sheet would pass 300 rows (`run_of_show_row_limit`), never a partial insert.
8. Insert uses the editor's "new row" defaults only for nothing: rows keep the lengths saved in the segment.
9. "From the library" sits in each row's menu (below the three Add items), so "the row you were on" is the row whose menu was opened. The panel's button reads "Insert below <row title>".
10. Start from opens on, in order: the default template for this show, the suggested earlier date, the first template, Blank. A tab with nothing to offer is hidden (no templates: no Template tab).
11. Templates are offered on every date, including the first date of a new show (the whole point). Start from an earlier date stays limited to the same show.
12. `export_my_data` lists templates and segments the user created (names only); `created_by` is `on delete set null`.
13. Retention: templates and segments are kept until someone deletes them or the organization is deleted. Privacy and Trust retention rows updated.

## Review Focus

- Apply on a sheet that has rows without replace: refused with `run_of_show_copy_target_not_empty`, and no checkpoint is left behind (rolled back).
- Apply with replace: exactly one `before_template` checkpoint holding the rows before, then the template rows, no artist links, `copied_from_template_id` set and `copied_from_sheet_id` null.
- Segment insert in the middle of a 299-row sheet with a 2-row segment: refused, sheet unchanged.
- The tag clears on title, length, cell edits and survives a move.
- A producer without the edit right, an artist and anon see zero template and segment rows and cannot call any RPC.
- Sample org: the guard refuses writes.

---

### Task 1: Schema, RPCs and pgTAP

**Files:**
- Create: `supabase/migrations/20261217000000_run_of_show_templates_segments.sql`
- Create: `supabase/tests/run_of_show_templates.test.sql`, `supabase/tests/run_of_show_segments.test.sql`

**Interfaces (SQL):**
- `run_of_show_templates(id, org_id, name, description, columns, builtin_columns, column_order, rows jsonb, row_count int, total_seconds int, default_show_id uuid null references shows on delete set null, created_by, created_at, updated_at)`; unique index `(org_id, lower(name))`.
- `run_of_show_segments(id, org_id, name, rows jsonb, row_count int, total_seconds int, created_by, created_at, updated_at)`; unique index `(org_id, lower(name))`.
- `run_of_show_sheets.copied_from_template_id uuid null references run_of_show_templates on delete set null`.
- `run_of_show_rows.source_segment_id uuid null references run_of_show_segments on delete set null`.
- `save_run_of_show_template(p_sheet uuid, p_name text, p_description text) returns uuid`
- `update_run_of_show_template(p_template uuid, p_name text, p_description text) returns void`
- `set_run_of_show_template_default(p_template uuid, p_show uuid) returns void` (null clears; one default per show: setting it clears any other template's default for that show)
- `delete_run_of_show_template(p_template uuid) returns void`
- `list_run_of_show_templates(p_org uuid)` returns `id, name, description, row_count, total_seconds, column_labels text[], default_show_id, used_on int, updated_at`
- `run_of_show_template_dates(p_template uuid)` returns `show_date_id, date, show_title, venue` (sheets made from it that still have rows), for "Used on".
- `copy_run_of_show_from_template(p_show_date uuid, p_template uuid, p_replace boolean default false) returns uuid`
- `save_run_of_show_segment(p_sheet uuid, p_row_ids uuid[], p_name text) returns uuid`
- `rename_run_of_show_segment(p_segment uuid, p_name text) returns void`, `delete_run_of_show_segment(p_segment uuid) returns void`
- `insert_run_of_show_segment(p_sheet uuid, p_after_row uuid, p_segment uuid) returns int` (rows added; `p_after_row` null appends)
- `run_of_show_checkpoint` gains `before_template`.
- Error codes: `run_of_show_template_name_taken` (23505), `run_of_show_template_limit`, `run_of_show_segment_limit`, `run_of_show_segment_too_long`, `run_of_show_template_empty`, `run_of_show_template_not_found`, `run_of_show_segment_not_found`, `run_of_show_name_invalid` (22023).

- [ ] Write the failing pgTAP tests (gates per role, limits, name clash, apply with and without replace, checkpoint, tag clearing, insert positions and the 300 bound, sample guard, export_my_data).
- [ ] Write the migration. Run the tests on the local pgTAP harness (project memory recipe) until they pass, plus the existing run of show suites.

### Task 2: Data access and hooks

**Files:** `src/data/runOfShow.ts` (+ test), `src/hooks/useRunOfShow.ts` (+ test), `src/lib/runOfShow/errors.ts` (+ test), types in `src/integrations/supabase/types.ts` are not regenerated here: new RPCs go through the existing `callPendingRpc` cast, removed at the next regen.

- [ ] `fetchRunOfShowTemplates`, `saveRunOfShowTemplate`, `updateRunOfShowTemplate`, `deleteRunOfShowTemplate`, `setRunOfShowTemplateDefault`, `fetchRunOfShowTemplateDates`, `copyRunOfShowFromTemplate`, `fetchRunOfShowSegments`, `saveRunOfShowSegment`, `renameRunOfShowSegment`, `deleteRunOfShowSegment`, `insertRunOfShowSegment`, tested with `supabaseFake`.
- [ ] Hooks with query keys `['run-of-show','templates',orgId]` and `['run-of-show','segments',orgId]`; apply and insert invalidate `['run-of-show']`.
- [ ] Error key map for the new codes.
- [ ] `fetchRunOfShow` maps `source_segment_id` and `copied_from_template_id`.

### Task 3: Editor UI (cards 2 and 3)

**Files:** `StartFromPanel.tsx` (three-way), `TemplatePicker.tsx`, `SaveTemplateDialog.tsx`, `library/LibraryPanel.tsx`, `RowMenu.tsx`, `GridRow.tsx` (From library tag), `RunOfShowMoreMenu.tsx` (Save as template), `ReplaceFromTemplateDialog.tsx` for the not-empty race, tests beside each.

- [ ] Start from: segmented control (`ToggleGroup`) An earlier date / A template / Blank; template tiles with name, rows and length, column chips; primary "Start from <name>".
- [ ] More menu: Save as template opens a dialog with name and description.
- [ ] Row menu: From the library opens a right `Sheet` with search and tiles; the chosen tile shows "Insert below <row>".
- [ ] "From library" tag on tagged rows in the editor only.

### Task 4: Settings > Run of show > Library

**Files:** `src/components/settings/runOfShow/LibraryCard.tsx` (+ test), `RunOfShowSettingsTab.tsx`.

- [ ] Card with Templates and Segments tabs. Templates table: Name, Rows, Length, Used on (count, popover listing the dates with links), Updated, Rename, Delete. Segments table: Name, Rows, Length, Updated, Rename, Delete. Delete confirms and says sheets keep their rows.

### Task 5: Help, privacy, Trust, system map, changelog

- [ ] Help items (EN and DE) for templates and segments; privacy retention bullet and Trust retention row; changelog bullets inside the existing 2.0.0 entry (no version bump); `docs/system-map.md` + `src/data/systemMap.ts` only if a new automation (none expected: no cron, no trigger that sends anything).

### Task 6: Verify and ship

- [ ] `npm run lint`, the three typechecks, `npm run test:coverage`, pgTAP suites, copy lint. Open the PR against `claude/project-thread-fi1e4u` (retarget to main when 435 merges), subscribe, fix CI and review comments.
