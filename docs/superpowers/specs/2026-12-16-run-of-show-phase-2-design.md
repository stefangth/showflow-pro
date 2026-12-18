# Run of show, phase 2: design

Status: draft, 2026-12-16. Mockups await the owner's approval; nothing below is built until
they are approved. Builds on `2026-12-15-run-of-show-design.md` (the MVP, all merged).

## Intent

Stefan toured the Rundown interactive demo of a competing product on 2026-12-16 and asked to
close every gap except the teleprompter ("you can skip the prompter for now"). He added two
asks of his own:

- Every column can be renamed and hidden. Today Time, Length, Title and Artists are fixed.
- When the module is on, the date card on Shows and Bookings gets a "Create run of show" or
  "Edit run of show" button next to "Start filling".

Anti-goals from the MVP still hold: nothing may look like the competitor's product, a sheet
never changes because another date was edited, and a share link never leaks more than the
owner chose to show.

## Mockups (approval gate)

| Track | Canvas | Cards |
|---|---|---|
| Grid and sharing | https://claude.ai/artifact/WdzQDtmeiHr3ABra9CgyhY | built-in columns, hidden Title/Time, Starting columns, date card button, leave out of timing, share column choice, phone share page |
| Live show | https://claude.ai/artifact/7JKBSr9Zqq7wDdEpFEvTas | plan strip, go live, live editor, phone caller, follow view, speaker timer + timer link, actual vs planned, edge cases |
| Library and content | https://claude.ai/artifact/5tMBGfDJTnqkUNn89PVUnM | history, templates, segments, CSV import, rich text, images and files |

Every "my call" below is a proposal until Stefan approves the matching card.

## Gap map

| Gap seen in the tour | Phase 2 answer | Section |
|---|---|---|
| Fixed planned start, length, end in the header | Plan strip | Live show |
| Mute a row's duration | Leave out of timing | Grid |
| Rich text in cells | Markdown subset | Content |
| Images in cells | Cell images | Content |
| Templates, reusable segments | Templates, segments | Library |
| CSV import, files per event | CSV import, Files panel | Library, Content |
| Guest pass with column choice | Per-link column choice | Sharing |
| Show caller with live over/under | Live show calling | Live show |
| Speaker timer view | Timer page + timer link | Live show |
| History | Version history | Library |
| Prompter | Skipped (owner) | |

## Grid

### Built-in columns

- Time, Length, Title and Artists get the header menu department columns have: Rename,
  Hide, Move left, Move right, "Reset to default name" (shows the name it goes back to),
  plus the resize edge. They cannot be removed; the menu says so quietly. Department columns
  keep Rename, Hide, Move left, Move right, Remove.
- Column order (Stefan 2026-12-16: a Notes column must be able to sit right of Title): one
  order across built-in and department columns, stored as
  `run_of_show_sheets.column_order jsonb`, an array of keys (`time`, `duration`, `title`,
  `artists` and department column keys). Keys missing from it fall back to the default order
  (the four built-ins, then department columns in their array order); unknown keys are
  ignored, so adding or removing a column never breaks it. Department keys can never be a
  built-in key: the add RPC already generates `col_` keys, and `run_of_show_columns_valid`
  gains a check rejecting `time`, `duration`, `title` and `artists`, so settings, import and
  templates cannot introduce one either. `remove_run_of_show_column` also prunes the key from
  `column_order`; renaming keeps the key, so the order and `live_notes_column` are unaffected. `move_run_of_show_column` accepts
  built-in keys and writes `column_order` under the same lock. The row drag handle stays at
  the far left whatever the order. Hiding a column keeps its slot, so showing it again puts it
  back where it was. The order applies everywhere a column shows: editor, read view, date
  tab, live and follow views, PDF, CSV, share page. Copy and templates copy `column_order`
  as is; they already copy department column keys unchanged (cells are keyed by them), so no
  remapping is needed. Tests: keyboard movement and the drag handle with a department column
  placed first, and a missing or unknown key in `column_order`.
- Storage: a new `run_of_show_sheets.builtin_columns jsonb`, a map keyed `time`, `duration`,
  `title`, `artists` to `{ label?, width?, visible? }`. A missing key or a missing field means
  the default. This keeps the 12-column limit and `run_of_show_columns_valid` untouched
  (validated by a new `run_of_show_builtin_columns_valid`). Default labels stay in i18n so
  they follow the language and vocabulary; a typed label is stored as typed.
- Edits go through one RPC, `update_run_of_show_builtin_column(p_sheet, p_key, p_patch)`,
  same locking and per-key merge as `update_run_of_show_column`.
- Widths move from `GRID_WIDTH` classes to data with the current values as defaults.
- At least one column stays visible: the last visible column's Hide is disabled.
- Section and note rows always render as full-width bands, even with Title hidden. Hiding
  Time or Length hides only the display; timing, totals and live mode still use durations.
- Artists still also depends on `booking_flow` (`showArtists`); hide and rename apply on top.
- Keyboard movement counts visible cells, not `2 + cols.length`.
- Labels and visibility flow everywhere a column shows: read view, date tab, PDF, CSV, share
  page. Copy from an earlier date and templates copy `builtin_columns` too.
- Settings > Starting columns lists the four built-ins in their own group (rename, shown or
  hidden); the order of all columns is set on the sheet, not in settings; the 12 limit
  counts department columns only. The existing `run_of_show_columns` setting gains a
  `builtin` object with the same shape, validated by the existing `app_settings` trigger.
  The copy "Time, length, title and artists are always there" is replaced.

### Leave out of timing

- Row menu: "Leave out of timing" / "Count in timing" on item rows. New column
  `run_of_show_rows.timed boolean not null default true`.
- A row that is not timed shows its length dimmed with a "Not timed" marker and the clock
  time it falls at; it does not push the rows after it and is excluded from the total.
- `timing.ts` gains the rule test-first, and it is the one definition of "timed": the
  total, total vs plan, the plan strip's planned end, live over/under and the share and
  timer views all use the timed total. CSV export adds a "Timed" yes/no column; PDF shows
  the marker. Live mode never makes it the current row.

## Date card button

- When `run_of_show` is entitled and the viewer can read run of show, the date card shows a
  secondary button: "Create run of show" when the date has no sheet or zero rows, "Edit run
  of show" when it has rows and the viewer may edit, "View run of show" for readers. The
  booking primary ("Start filling" etc.) stays primary.
- Which card (Stefan, 2026-12-16: "All three places"): the Day detail rail card (with a
  status line: "Not started", or rows, total and plan), the Agenda lens row, and the Waiting
  on you lens card.
- "Create" with an earlier date of the same show available opens the editor on the Start from
  panel; otherwise it opens a blank sheet.
- Data: a batched `run_of_show_sheet_summaries(p_show_date_ids uuid[])` read returning row
  count and total per date, so a list does not fetch every sheet. Gated by the entitlement and,
  per id, by the same predicate as reading the sheet (editors, plus booked artists when artist
  access is on), never `is_org_member` alone. Ids from another org or ones the caller cannot
  read return no row. pgTAP covers another org, an unbooked artist and anon.

## Sharing

- Each share link gets its own column choice and an optional name ("Lighting desk").
  New columns on `run_of_show_share_links`: `name text`, `columns jsonb not null` (list of column keys,
  built-in keys included; the A2 migration backfills every existing link with the sheet's
  visible column keys at that moment, never `artists`, so a column added later never appears on an old link), `kind text` (`sheet` or `timer`, see Live show), `share_files boolean default
  false` (see Content).
- Title is locked on, Artists locked off ("Artist names never appear on links", MVP owner
  decision). A column added later stays off on existing links.
- One rule for what a link shows: a column appears only if it is visible on the sheet **and**
  chosen on the link. The sheet always wins; a link can only narrow it. "Title locked on"
  means the link cannot switch Title off; if the sheet hides Title, the link hides it too,
  and section and note rows still show as bands. A column hidden on the sheet shows in the
  dialog as "Hidden on the sheet", unavailable, and comes back on the link if the sheet shows
  it again and the link had it chosen.
- Links always use the sheet's current labels, renamed built-ins included.
- `run-of-show-view` filters cells and built-ins by the link's choice server-side. Changes
  reach open pages within the existing ~45 second lag (state it in the dialog).
- `run-of-show-ops` gains `link_update` (name, columns, share_files), same guards as create.
  The table check allows `kind in ('sheet','timer')`; until B2 ships, `link_create` and
  `link_update` reject anything but `sheet` with `400 invalid_kind`.
- MVP tokens are 64 hex characters from two `gen_random_uuid()` values (244 random bits
  from the CSPRNG), so a plain SHA-256 digest with indexed equality is safe.
- Token hashing moves here (A2), before any new link type or download exists: no plaintext
  column is kept, the function hashes the incoming token once and looks up the SHA-256
  digest by indexed equality, the one-time migration hashes in place without logging tokens, and new links store a SHA-256 of
  the token and show the full link only once, at creation, with a clear
  "Copy it now" step. A one-time migration hashes the stored tokens of existing links; they
  keep working (nothing is revoked) but can no longer be copied again. The dialog says so on
  those links and offers "Make a new link" in one click. The help entry and changelog
  mention it.
- The phone share page shows each column as a label and value; no "x of y" count.

## Live show

### Plan strip

Editor header: planned start, planned length, planned end, total vs plan, always visible.
When live it turns into the live bar.

### Live state

- New table `run_of_show_live`, one row per sheet, separate from the sheet so each step does
  not bump `run_of_show_sheets.updated_at` (the share ETag). Columns: `sheet_id` (pk,
  cascade), `org_id`, `state` (`idle`, `live`, `paused`, `ended`), `current_row_id` (set null
  on delete), `current_started_at`, `paused_at`, `paused_seconds`, `show_started_at`,
  `ended_at`, `caller_user_id`, `step_seq int`, `keep_times bool`, `run_id uuid`,
  `updated_at`. Org template, `org_isolation`, `zz_sample_readonly_guard`, realtime.
- New table `run_of_show_live_log`: one row per played row (`run_id`, `sheet_id`, `org_id`,
  `row_id` set null on delete, `title` snapshot, `planned_seconds`, `started_at`,
  `ended_at`). Feeds actual vs planned and export. `run_id` keeps rehearsals apart.
- RPCs, each checking the edit right and locking the live row: `start_run_of_show_live(p_sheet,
  p_keep_times)`, `step_run_of_show_live(p_sheet, p_expected_seq, p_dir)` (refuses a stale
  `step_seq`, which is how a double Next is ignored), `pause_...`, `resume_...`, `end_...`
  (all of them take `p_expected_seq` and bump `step_seq`, so a stale caller cannot pause or
  end the show and a stale Next retried after a Pause is refused; a refused call returns
  `stale` with the current state, and the client resyncs quietly),
  `take_over_run_of_show_live` (bumps `step_seq`, so the previous caller's in-flight Next is
  refused). Each returns the state plus the server's `now()` so clients
  correct their clock offset; countdowns are computed on the client from that.
- Realtime: UPDATE on `run_of_show_live` filtered by `sheet_id`, no DELETE listener (realtime
  does not apply RLS to deletes). Caller presence through a Realtime Presence channel
  `run-of-show-live:<sheet_id>`; after 30 seconds without the caller, other editors see "Take
  over calling".

### Behaviour

- Who can call: anyone with the edit right (my call; alternative is a new "Call the show"
  capability in Roles and rights).
- Go live on the show day starts at once; on another day it asks "Go live for a rehearsal?"
  and by default does not keep that run's times.
- Next skips sections, notes and rows left out of timing. Editing stays on while live.
- Live bar: current title, item countdown, running ahead or behind, projected end, planned
  end, clock; Back, Pause or Resume, Open timer, End show, a large Next. Keys Space or Right
  for Next, Left for Back, P for Pause, anywhere on the page for the caller (Stefan, 2026-12-17:
  focus-only keys did nothing after Go live), the grid included (it moves cells with Up, Down
  and Tab only). Inputs, menus, lists and dialogs keep their own keys, and a focused button or
  link keeps Space.
- Rows: done rows muted with actual length and difference, the current row fills as time
  runs, the next row says "Up next".
- Colours from `TONES`: ahead or on time is the success tone, behind is amber (waiting), an
  item over its time is red (risk).
- The live editor and every follow view show all visible columns in the sheet's order, so a
  Notes column right of Title stays there while live. One department column can be picked as
  the caller's notes with "Show while calling" in its header menu (stored as
  `run_of_show_sheets.live_notes_column`, a column key or null; matching on the label would
  break on renames and in German). The live bar and the phone caller layout show that
  column's value for the current row (my call, to confirm). Only a visible department column
  can be picked; `remove_run_of_show_column` nulls `live_notes_column` in the same
  transaction, and while the picked column is hidden the live bar and caller show no notes
  (the menu item comes back when it is shown again). Copy and templates copy it with the
  columns.
- Phone: when live, the editor opens the caller layout (big Next, current and next, countdown,
  ahead or behind) with the full sheet one tap away. The current row's notes (the "Show while
  calling" column) show under its title, and the next row's notes show small. A phone share
  link shows notes small under each title only when the link shares that column, which
  needs it visible on the sheet (the sheet-wins rule above).
- Follow view (date tab, artist full view, public share page): "Live" indicator, current row
  highlighted, auto-scroll with a Follow switch that turns off when the viewer scrolls away,
  "Jump to now", paused and ended states. The share page polls every 5 seconds while live and
  every 30 otherwise; the view function returns the live state and includes the live row's
  `updated_at` in the ETag.
- Throttle for live: a crew on one venue network shares one IP, so today's 120 per IP per
  minute would cut off the tenth follower. Buckets, checked in this order, each request
  charged once per bucket it passes:
  1. **Per IP, before any lookup: 1,500 per minute.** Bounds how many token lookups one
     address can cause.
  2. Hash the token once and look it up by indexed equality.
  3. **Unknown, revoked or expired token: 30 per IP per minute** in a separate bucket, so
     probing is slow while real followers on the same network are unaffected.
  4. **Valid token, sheet not live: 120 per token hash plus IP** (today's limit, now per link).
  5. **Valid token, sheet live: 1,200 per token hash plus IP**, sized for 80 followers at
     5 s (960 a minute) with a quarter left for reloads, retries and second tabs.
  6. **Per token across all IPs: 3,000 per minute** (about 200 followers with the same
     headroom), so a leaked token cannot be hammered cheaply from many addresses.
  Bucket 6 sits above bucket 5 on purpose: one address cannot reach it, it only bounds many
  addresses together. The raw token never reaches a bucket key, table or log. Deno tests cover
  each step, including that an unknown token and a valid not-live token never get the live
  limit, and that 80 followers on one IP polling a live sheet get no 429.
  Polls are cheap 304s between steps. A step changes the ETag for every follower, so it causes
  one burst of up to one full response per follower; the body is small and the buckets already
  count those requests. On a 429 or a network error the page keeps the last state, shows
  "Reconnecting", honours `Retry-After`, and keeps counting down from the last known state.
  Pushing live state to anonymous viewers over Realtime broadcast is the upgrade path if
  this proves too slow or too heavy.

### Speaker timer

- Full-screen page `ROUTES.RUN_OF_SHOW_TIMER` (`/run-of-show/:showDateId/timer`) opened in its
  own window from the live bar, and a public timer page for a `kind = 'timer'` share link
  (`/run-of-show/share/:token` renders the timer when the link is a timer link).
- Shows the current item title, a very large countdown, the next item, ahead or behind. Last
  minute amber, over time red and counting up; paused and before-the-show states. Timer links
  show only titles of timed rows and the countdown: no cells, no artists. Choosing the
  Timer type in the share dialog is the owner's opt-in; the dialog lists exactly what a timer
  link shows before it is made. Rows left out of timing never appear; if the sheet hides
  Title, a timer link shows only the countdown.

### Actual vs planned

After the show (or a kept rehearsal) a view lists planned and actual start and length per row
with the difference and the total. CSV and PDF export can include actual times. Actual times
are recorded only while live, on Next; later edits do not change them.

## Library

### Version history

- `run_of_show_versions`: `id`, `org_id`, `sheet_id` (cascade), `kind` (`session`,
  `checkpoint`, `named`), `label`, `summary jsonb` (counts per change kind), `snapshot jsonb`
  (columns, builtin columns, rows with position, kind, title, duration, timed, cells, artist
  ids), `created_by`, `created_at`, `last_edit_at`.
- Sessions: one per sheet (not per user) while edits by anyone are less than 10 minutes
  apart, so sessions never overlap; the entry lists everyone who edited in it. The
  snapshot is the sheet **before** the session's first edit, taken inside the edit RPCs by a
  shared step (`run_of_show_open_session`) that runs before the change is applied, so it never
  includes the edit itself and no session is ever left without one. The common path (an
  open session for this sheet) is one indexed lookup and no snapshot, so cell edits stay
  fast. The state after session N
  is the snapshot of the next entry, or the current sheet for the newest. The list shows what
  each session changed (`summary`, computed when the session closes or on read, never written
  on every edit); "Restore" on an entry brings
  back the state after it. Checkpoints and named versions are points in time, not sessions:
  each stores the sheet as it was at that moment and restores exactly that, so pruning
  sessions never changes what a kept entry restores. A session's "after" state is only
  offered while the next entry still exists; the prune removes the oldest sessions first
  and never leaves a kept session without its successor. Checkpoints before go live, Start from or replace, import, template apply and restore.
  "Save version" with a name.
- Retention: sessions 90 days (nightly prune), checkpoints and named versions while the sheet
  exists. Privacy and Trust retention rows updated in the same PR.
- Personal data: `created_by` (versions, templates, segments, files) and `caller_user_id`
  (live) reference users with `on delete set null`; `anonymize_user` nulls them, and
  `export_my_data` lists versions, templates and segments the user created. Snapshots and
  the live log hold artist ids and copied row titles: a side table
  `run_of_show_version_artists (version_id, artist_id)` with an index records which versions
  mention an artist, so an AFTER DELETE trigger on `artists` rewrites only those snapshots (bounded: one
  artist appears in at most the versions of the sheets they were on; restore also drops
  unresolved ids), and `delete_org` and date or sheet
  deletion cascade. Restore drops ids that no longer resolve. pgTAP covers the scrub.
- `run_of_show_live_log` lives as long as its sheet (it is the show's record, like
  checkpoints), holds no user ids, and keeps row titles as typed. Names someone typed into a title are not
  scrubbed when an artist is deleted; the Trust retention row says so plainly.
- `uploaded_by` on `run_of_show_files` follows the same set-null rule.
- `restore_run_of_show_version` writes a checkpoint first, then replaces columns, rows and
  links in the existing lock order (rows first, then sheet). Refused while live. Links to
  artists no longer booked keep the "No longer booked" chip. Only editors see history. No
  compare view in v1.

### Templates

- `run_of_show_templates`: org-wide, name unique per org (case-insensitive), description,
  `columns`, `builtin_columns`, `rows jsonb` (no artist links), `default_show_id` (nullable,
  set null), at most 50 per org. Copied when used; later template edits do not reach sheets.
- "Save as template" in the editor menu. Start from offers an earlier date, a template, or
  blank; a template marked default for a show is offered first.
- Settings > Run of show > Templates: rename, delete, see where used
  (`run_of_show_sheets.copied_from_template_id`, set null on delete).
- RPCs `save_run_of_show_template`, `copy_run_of_show_from_template(p_show_date, p_template,
  p_replace)` mirroring `copy_run_of_show`.

### Segments

`run_of_show_segments` (name, `rows jsonb`, at most 30 rows, no artist links). Saved from a
row selection, inserted as a copy from the Add row menu or a library panel
(`insert_run_of_show_segment` renumbers positions and enforces 300 rows). Rows carry
`source_segment_id` for a "From library" tag that an edit clears. Linked segments that update
everywhere: later, only if asked.

### CSV import

Start from option and editor menu item. Upload or paste, map columns (Title, Length, kind,
department columns, new column), preview with computed start times and row warnings, then
append or replace. Comma and semicolon files; lengths like `6:30`, `1:05:00`, `90` (minutes),
`90s`; a bad length imports as 0 with a warning. Pure parsing in
`src/lib/runOfShow/importCsv.ts`; one set-based RPC `import_run_of_show_rows(p_show_date,
p_columns_to_add, p_rows, p_mode)` with a checkpoint first on replace. Formula-injection-safe
on the way back out is already handled by export.

## Content

### Rich text

A safe Markdown subset (bold, italic, bulleted list, links whose scheme is http or https;
the render-time allowlist is the real defence, the SQL check is a coarse backstop that
rejects any link target not matching `^https?://` case-insensitively (`~*`), and the
render allowlist is case-insensitive too, with one shared list of test
vectors (`JavaScript:`, `java\tscript:`, `data:`, leading spaces, control characters) run
against both the SQL function and the TypeScript renderer; rendered with `rel="noopener noreferrer"`) in cells; titles get bold
and italic only. Rendered as React text nodes, never as HTML. Shared renderer for editor,
read views, share page and PDF; a plain-text stripper for CSV. The 2,000 and 200 character
limits count visible text through an immutable `run_of_show_plain_text()` SQL function. Floating
toolbar on selection plus the usual shortcuts.

### Images and files

- Private bucket `run-of-show-files`, path `{org_id}/{sheet_id}/{file_id}`; storage policies,
  `run_of_show_files` RLS and signed-URL minting all use the same predicate as reading the
  sheet (editors, plus booked artists when artist access is on), never plain
  `is_org_member`; writes need the edit right. pgTAP covers an unbooked artist reading
  neither the rows nor the objects.
- `run_of_show_files`: `kind` (`cell_image`, `attachment`), `row_id` + `column_key` for cell
  images (set null on row delete, see below), name, mime, size, path, `share_on_links`, uploaded_by. One image
  per cell; JPG, PNG, WebP up to 10 MB; attachments PDF, images, Office up to 25 MB, 20 per
  sheet; downloads are short signed URLs only.
- Share links: a "Share files" switch per link, off by default, plus a per-file switch; cell
  images show only when their column is shared. `run-of-show-view` returns short-lived
  signed URLs only for allowed files. Tokens are already hashed since A2, which satisfies
  the MVP rule "hash tokens before a link gains a download". Signed URLs live 5 minutes,
  longer than the 15 second share cache, and the ETag includes a 1 minute time bucket, so a 304 never
  leaves a client with a URL that has less than 4 minutes to live. A Deno test in C5 checks
  that a 304 is only served for a body issued in the current bucket.
- Restore and images: a cell image's file id is stored in the cell value, and
  `run_of_show_files.row_id` is `on delete set null`, not cascade, so replacing rows never
  deletes an image. Snapshots carry the cell values and therefore the file ids; restore
  brings an image back as long as its file still exists. A nightly job deletes cell images
  no longer referenced by the sheet or any of its versions (object and row). It keys on the
  file id found in cell values and snapshots, never on `row_id`; a null `row_id` alone does
  not make a file an orphan. C5 extends the
  snapshot shape for this, so C5 depends on C1.
- Copying a sheet or template copies images, not files. Deleting a file is final. Sheet or
  date deletion removes objects through an ops action. Deletions that bypass it (`delete_org`,
  cascades from `delete_my_account` or `anonymize_user`) leave storage objects whose row is
  gone: the same nightly job deletes any object under the bucket whose file row no longer
  exists and that is older than 24 hours, so an upload in flight (object written before its
  row) is never pruned. Trust Center subprocessor and
  retention lines updated.

## Gating, help, docs

- Everything stays behind the `run_of_show` entitlement and the existing capabilities.
- Every new table scoped to an org carries its own `org_id` (not only a parent foreign key),
  RLS with explicit policies, the RESTRICTIVE `org_isolation` policy and the
  `zz_sample_readonly_guard` trigger, in the same migration that creates it.
- Each PR updates help (`src/lib/help/items.ts`, EN and DE), the page mini if the page changes,
  `docs/system-map.md` + `src/data/systemMap.ts` for new automation, and the changelog in the
  release PR.
- Copy in the `runOfShow` and `settingsRunOfShow` namespaces, vocabulary variables, Du-form,
  no dashes.

## Open questions for Stefan

1. Resolved 2026-12-16: the button goes on all three cards.
2. Who can call the show: edit right (proposed) or a new capability.
3. Segments as copies in v1 (proposed) or linked.
4. Files on share links off by default with a per-link switch (proposed).
5. Hashing share tokens (in A2) means an existing link keeps working but can no longer be copied again from the dialog, only at creation. Proposed; the alternative is no timer links and no files on links.
6. All calls marked "my call" on the three canvases.

## B1 decisions

Recorded from the B1 plan (`docs/superpowers/plans/2026-12-16-run-of-show-live.md` header) as built.

1. One planned end everywhere: planned start plus the date's planned length, or plus the timed total when there is no planned length; ahead or behind is projected end minus that planned end.
2. The server fixes a run's planned start at Go live (`planned_start_at`): the session's time on the show date (Europe/Berlin) when the show is today, otherwise the moment Go live was pressed.
3. Only the current caller has Next, Back, Pause and End; the server refuses a step from anyone else (`not_caller`), any editor may take over at any time, the 30 second "stopped answering" banner is a UI rule only, and `take_over` while idle or ended returns `not_live`.
4. Next on the last timed row and Back on the first are disabled; the caller ends the show with End show.
5. Back logs a new play of the previous row; a row's actual length is the sum of its log entries (B3 relies on this).
6. A rehearsal that does not keep its times deletes that run's log rows at End show; kept runs stay as long as the sheet.
7. End show asks for confirmation in an `AlertDialog` ("End the {{show}}?"), the one element not on the mockup. Approved by Stefan 2026-12-16.
8. The presence payload is `{ user_id }` only; the caller's name is joined from `profiles.display_name` at read time and never stored.
9. Next and Back while paused step and stay paused: the closing log row gets the paused span added, the new row starts paused at zero elapsed; End while paused does the same for the closing row.
10. Europe/Berlin decides "is the show today" and the session time, as the booking engine does (`berlinDateKey`).
11. A run with no activity (`last_activity_at`, written only by start, step, pause, resume and take over) for over 12 hours counts as abandoned: not live, treated as ended at the next Go live (log closed, and deleted if it did not keep times), and the page shows the plan strip. No cron job.
12. Presence is advisory only: the server never reads it; it only decides when the amber banner shows. A private channel with a `realtime.messages` policy is the upgrade path.

Also built: a step that meets a row being moved or deleted is refused with `busy` (the RPC does not wait on the row lock), and the client retries it once after 300 ms, and only while the step sequence is unchanged so a retry can never step twice.

## B2 decisions

Recorded from the B2 plan (`docs/superpowers/plans/2026-12-17-run-of-show-follow-and-timer.md` header) as built.

1. The edge shares the live math by mirroring (`timing.ts`, `live.ts` through `scripts/mirrors.manifest.json`); the view uses `normaliseAbandoned`, `plannedEndMs` and `followState` from the mirror.
2. The public live block names the current row by `position`, never by id.
3. A run ended more than 12 hours ago reads as idle; an abandoned run reads as ended at its last activity (ruling F1). The ETag includes this state, so both flips reach open pages with no row change.
4. Follow views never show actual times: done rows show their planned length. "Actual times" means the per-row live log; the show's start and end and the current row's start may appear (ruling F4).
5. "Done" is position based: callable rows before the current one.
6. While the sheet is live or paused the view answers `Cache-Control: private, no-cache`, otherwise `private, max-age=15`.
7. The client offset to the server clock is recomputed only when `serverNow` changes, so a 304 cannot skew countdowns.
8. Booked artists read live state through the narrowed `run_of_show_follow_state(p_sheet)` RPC (no caller, run id, step sequence or `keep_times`), polled 5 s live and 30 s otherwise; staff follow over realtime.
9. Five throttle buckets (1,500 per IP; 30 per IP for unknown or dead tokens; 120 per link and IP idle; 1,200 live; 3,000 per link), charged in order and stopping at the first refusal, keyed by keyed hashes of the IP and token hash, never the raw token.
10. A 429 carries `Access-Control-Expose-Headers: Retry-After`; the value stays 60 seconds.
11. A link hiding Time and Length gets a live block with all seven timing fields null (ruling F3).
12. A timer link ignores the column choice: show name, date, zone, session starts and timed rows as `{ position, title, durationSeconds }`, empty titles when Title is hidden.
13. Timer links store `columns = ["title"]`; `columns` on a timer link and `kind` on `link_update` are 400.
14. The date tab shows a window: last done row, current row, next two, all visible columns, no Follow switch (the mockup has none).
15. "Your next moment" is the viewer's next row at or after the current one, at its projected start.
16. The in-app timer page is open to anyone who can view the sheet, renders without chrome and opens in its own named window (`run-of-show-timer-<sheetId>`, no `noopener`, so a second click reuses it).
17. Last minute is `0 < remaining <= 60`; over time counts up as `+m:ss`; the ring is a `ring` class on each `TONES` entry.
18. The countdown uses one new `timer` fontSize token, documented in `docs/ui-conventions.md` as the stage-display exception.
19. The share route is defined before the timer route, so `/run-of-show/share/timer` renders the share page; a routing test pins it (ruling F10 replaced the planned `runOfShowRoutes()` helper).
20. Help ids: B2 takes `P4.18` (producer) and `R3.8` (artist); B3 reserves `P4.19`.

Approval items A to E (Reconnecting state, timer idle, timer ended, timer link row in the share dialog, follow footer on the desktop full view) are built as proposed and await Stefan's approval from screenshots of the real screens (ruling F9).

## B3 decisions

Recorded from the B3 plan (`docs/superpowers/plans/2026-12-17-run-of-show-actuals.md`) as built.

1. No migration. A run is the set of log rows sharing a `run_id`. Only runs whose every entry is closed are listed; the run in progress (live or paused) and an abandoned run that B1 has not closed yet are left out until they close.
2. Run kind has no stored flag: a run whose first `started_at` falls on the show date in the date's zone is a Show, any other day a Rehearsal. Rehearsals that did not keep times are deleted at End show (B1 decision 6), so every listed rehearsal is a kept one.
3. Planned start of a run: the latest run (its `run_id` equals `run_of_show_live.run_id`) uses the stored `planned_start_at`. An older Show run uses the session start on the show date, in the date's zone, nearest its first `started_at`; an older Rehearsal run uses its own first `started_at`.
4. "Called by" shows only for the latest run (`run_of_show_live.caller_name`, the caller at the end). Older runs show no caller: the log holds no user ids by design (privacy 3.8) and adding one would need a migration and a privacy change.
5. Planned length per row is the log's `planned_seconds` of its first play, not today's sheet value; a callable row never played uses today's length. Planned starts accumulate those lengths in position order from the run's planned start. A run's planned end and length are the date's planned length, or, with none, the sum of the per-row planned seconds the table uses (ruling R2).
6. Row order: today's sheet rows in position order, sections as bands, notes and untimed items left out. Log entries whose row was deleted (`row_id` null), or whose row is no longer a callable row (made untimed, turned into a section or note), follow at the end in `started_at` order under their title snapshot, badged Removed (ruling R1).
7. Difference is actual length minus planned length. Zero: On time (`neutral`); positive: `+m:ss`, `waiting` up to 60 s, `risk` above; negative: `m:ss early`, `confirmed`. Bars: width is the absolute difference over 1.5 times the largest absolute difference of the run, early bars left of the centre line, late bars right.
8. Summary tiles: Started (first `started_at` against the planned start), Ended (last `ended_at` against the planned end), `{{Show}} length` (ended minus started against the planned length), Longest overrun (largest positive difference with its title, or None). Started and Ended are `waiting` when more than 10 seconds late, `confirmed` when more than 10 seconds early, `neutral` otherwise; length stays `neutral`. The header date keeps the app's date format. When the viewer's zone differs from the date's zone, the summary also gives the time in the viewer's zone.
9. The export from the actual view is the table as on screen: CSV columns Kind, Title, Planned start, Actual start, Planned length, Actual length, Difference; the PDF prints the summary line and the same table on A4 landscape. File names get the suffix `-actual` before the extension. The plan export is unchanged. Difference cells are not formula-defused in the CSV because they hold no user text.
10. The Plan / Actual vs plan switch shows only for admins and producers, only when at least one listed run exists, and never while the sheet is live or paused. The view resets to Plan when the sheet goes live. Default is Plan; the choice is page state, not a URL parameter. Artists and link holders never get the toggle, the query or any actual time.
11. Help id `P4.19`. With more than one listed run a run picker (newest first) sits left of the switch.
