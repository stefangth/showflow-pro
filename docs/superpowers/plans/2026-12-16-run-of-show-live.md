# Run of show live show calling (B1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An editor can run the show from the sheet: a plan strip in the header, Go live (with a
rehearsal prompt on another day), a live bar with Next, Back, Pause, End show and a countdown,
live row states in the grid, a phone caller layout, take over when the caller drops out, and a
"Show while calling" notes column.

**Architecture:** Live state lives in its own table `run_of_show_live` (one row per sheet), changed
only through SECURITY DEFINER RPCs that check `can_edit_run_of_show`, lock the live row and refuse
a stale `step_seq`. Each played row is logged in `run_of_show_live_log`. Clients read the state
through one RPC that also returns the server clock, follow it over Realtime (INSERT and UPDATE
filtered by `sheet_id`), compute every countdown locally from a pure module, and see the caller
through a Realtime Presence channel.

**Tech Stack:** Postgres (plpgsql, RLS, pgTAP), supabase-js v2 Realtime (postgres_changes +
presence), React 18, TanStack Query v5, react-i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`, sections "Live show"
(Plan strip, Live state, Behaviour) and "Leave out of timing", plus the PR 428 additions ("Show
while calling", column order). Roadmap row B1 in
`docs/superpowers/plans/2026-12-16-run-of-show-phase-2-roadmap.md`. Approved mockup canvas:
https://claude.ai/artifact/7JKBSr9Zqq7wDdEpFEvTas (artboards Main, Live, Phone, Edges).
Out of B1: follow views for readers, artists and share links (B2), speaker timer and the timer
link (B2), actual vs planned view and export (B3), prompter (skipped).

## Global Constraints

- Starts building only after A0 (`rows.timed`, `timing.ts` timed rule) is merged to `main`.
  Rebase on A1 if it merged first (`RunOfShowGrid.tsx`, `gridKeyboard.ts`, `ColumnMenu.tsx`,
  header).
- Ships dark: everything behind the `run_of_show` entitlement; who may call = anyone with the
  edit right (`can_edit_run_of_show(org)` in SQL, `useRunOfShowAccess().canEdit` in the UI).
- Every new org table: own `org_id`, RLS on, explicit policies, RESTRICTIVE `org_isolation`,
  `zz_sample_readonly_guard`, in the migration that creates it.
- Realtime: never an unfiltered listener and never a DELETE listener (Realtime does not apply RLS
  to deletes).
- One definition of "timed": a row counts for the live show only if `kind = 'item'` and
  `timed = true` (A0). Next and Back skip everything else. Rows left out of timing are never current.
- Domain nouns are vocabulary variables (`src/i18n/vocabularyScan.ts`): live copy says "End
  {{show}}", "End the {{show}}?", "The {{show}} is still on {{title}}", "calling the {{show}}"; the
  live bar's accessible name is "Live". This overrides any quoted mockup sentence below that uses
  the bare noun.
- Merge order: A0 before B1 (hard). A1, B1 and C1 can merge in any order; each cross-lane item
  below says what the second one to merge does, so no order breaks a migration. If C1 is not on
  `main`, B1 defines `run_of_show_is_live` itself.
- UI rules (`docs/ui-conventions.md`): primitives first, no raw values, every time and duration a
  `<Metric>`, status colour from `TONES` (ahead or on time `confirmed`, behind `waiting`, an item
  over its time `risk`), copy through `t()` in the `runOfShow` namespace, EN and DE key parity,
  Du-form, no em or en dashes, no exclamation marks, vocabulary variables for domain nouns.
- No UI beyond the approved artboards. Mockup copy that names a gender ("Undo his step",
  "Ask him") ships neutral ("Undo that step", "Ask them").
- One PR, migration generated with a timestamped name, never applied by hand.
- PR body lists every decision below marked **(decision)** for Stefan.

## Decisions made in this plan (flag in the PR)

1. **(decision)** One "planned end" everywhere: planned start + planned length (the date's
   `duration_minutes`), or + the timed total when the date has no planned length. Running ahead or
   behind = projected end minus that planned end. This keeps the plan strip pill and the live pill
   saying the same thing.
2. **(decision)** Planned start of a live run is fixed by the server at Go live: the session's time
   on the show date (Europe/Berlin) when the show is today, otherwise the moment Go live was
   pressed (a rehearsal runs against its own start). Stored as `planned_start_at`.
3. **(decision)** Only the current caller has Next, Back, Pause and End. Other editors see the live
   bar without those buttons and with a secondary "Take over calling" button; the amber
   "stopped answering" banner appears after 30 seconds without the caller. The server refuses
   steps from a non-caller (`not_caller`). The 30 second rule is a UI rule only: the server lets
   any editor take over at any time (an editor can already end or edit the sheet, so a server
   heartbeat would add writes without adding safety). `take_over` in `idle` or `ended` returns
   `not_live`.
4. **(decision)** Next on the last timed row is disabled; the caller ends the show with End show.
   Back on the first timed row is disabled.
5. **(decision)** Back logs a new play of the previous row; a row's actual length is the sum of its
   log entries. B3 relies on this rule.
6. **(decision)** A rehearsal that does not keep its times deletes that run's log rows at End show.
   Kept runs stay as long as the sheet (Trust row + privacy bullet).
7. **(decision, approved by Stefan 2026-12-16)** End show asks for confirmation in an
   `AlertDialog` ("End the {{show}}?"), the one element not on the mockup.
8. **(decision)** Presence payload is `{ user_id }` only. The caller's name is never stored:
   `run_of_show_live_state` joins `profiles.display_name` at read time, so deleting or anonymizing a
   user needs no change to `anonymize_user` (spec "Personal data": `caller_user_id` references
   `auth.users` with `on delete set null`).

9. **(decision)** Next and Back while paused step and stay paused: the closing log row gets the
   paused span added to its `paused_seconds`, the new row starts paused at zero elapsed. End while
   paused adds the paused span to the closing log row the same way.
10. **(decision)** Europe/Berlin for "is the show today" and the session time, as the booking
   engine does (`berlinDateKey`); there is no org time zone in the schema.
11. **(decision)** A run whose `last_activity_at` (written only by start, step, pause, resume and
   take over, never by triggers, so a nulled caller or other row update does not reset it) is over
   12 hours old counts as abandoned:
   `run_of_show_is_live` returns false for it, `start_run_of_show_live` treats it as ended (closing
   its open log row at its `last_activity_at`, and deleting its log if it did not keep times), and the
   page shows the plan strip. No cron job. 12 hours outlasts any show plus interval. Accepted
   consequence: an abandoned rehearsal that did not keep its times keeps its log rows until the
   next Go live on that sheet or until the sheet is deleted; the privacy bullet and Trust row say
   "deleted when it ends, or at the next Go live if it was left running".
12. **(decision)** Presence is advisory only. The server never reads it; it only decides when the
   UI shows the amber "stopped answering" banner, and "Take over calling" is always offered to
   non-callers anyway (Decision 3). A client that fakes the caller's presence can at most hide that
   banner. The channel name holds the sheet UUID; a private channel with a `realtime.messages`
   policy is the upgrade path if this proves too open.

## Cross-lane agreements

- **Lane A (columns):** B1 owns `run_of_show_sheets.live_notes_column`, its setter RPC and the
  BEFORE UPDATE trigger that nulls it when its key leaves `columns`. `copy_run_of_show` is
  redefined by whichever of A1 and B1 merges second, carrying both lanes' fields.
- **Lane C (version history, PR 429):** C1 ships a stub `run_of_show_is_live(p_sheet uuid) returns
  boolean` (always false). B1 replaces its body with `exists (select 1 from run_of_show_live where
  sheet_id = p_sheet and state in ('live','paused'))`, or defines it with that signature if C1 is not
  merged. When C1 is merged, `start_run_of_show_live` calls
  `run_of_show_write_point(p_sheet, 'checkpoint', 'before_live', null, '{}'::jsonb)` after its locks,
  and B1 adds `live_notes_column` to `run_of_show_snapshot()`, the restore RPC and the
  `trg_run_of_show_history` column list. If B1 merges first, C1 does those.

## Review Focus

1. **The current row is deleted, or the sheet cleared, while live.** `current_row_id` becomes null
   (FK set null). Next must go to the first timed row in position order that this run has not
   played yet; Back to the last played row still on the sheet; the live bar shows "No row is
   current" and keeps the clock. Test in pgTAP (Task 2) and in `live.test.ts` (Task 1).
2. **Rows reordered while live.** Next follows today's position order from the current row, not the
   order at Go live. pgTAP test in Task 2.
3. **Clock skew between devices.** A device whose clock is 90 seconds off shows the same countdown
   as one in sync, because every RPC returns `server_now` and the client applies the offset.
   Vitest in Task 3 (`useRunOfShowLive` offset).
4. **Two presses in flight.** A second Next with the old `step_seq` (double tap, second device, a
   retry after Pause, or a takeover) is refused with `stale` and the current state; the client
   adopts it without an error toast, and shows the "moved a moment before you" toast only when
   another user made the step. pgTAP + Vitest (Tasks 2, 3, 7).
5. **Paused across a step and across a reload.** Elapsed time freezes at `paused_at`, resumes with
   `paused_seconds` added, and a page reload mid-pause shows the same frozen countdown. Vitest in
   Task 1, pgTAP in Task 2.

---

### Task 1: Live math, pure (`src/lib/runOfShow/live.ts`)

**Files:**
- Create: `src/lib/runOfShow/live.ts`
- Test: `src/lib/runOfShow/live.test.ts`

**Interfaces:**
- Consumes: A0's `TimedRowInput` (with `timed: boolean`), `totalSeconds`, `formatDuration` from
  `src/lib/runOfShow/timing.ts`.
- Produces:
  ```ts
  export type LiveStateName = 'idle' | 'live' | 'paused' | 'ended';
  export type RunOfShowLiveState = {
    sheetId: string; state: LiveStateName; currentRowId: string | null;
    currentStartedAt: string | null; pausedAt: string | null; pausedSeconds: number;
    showStartedAt: string | null; plannedStartAt: string | null; endedAt: string | null;
    callerUserId: string | null; stepSeq: number;
    keepTimes: boolean; runId: string | null; session: 1 | 2 | 3 | null; updatedAt: string;
    callerName: string | null; // joined at read time, never stored
  };
  export type LiveRow = { id: string; kind: 'item'|'section'|'note'; timed: boolean;
    durationSeconds: number | null; title: string };
  export type LiveLogEntry = { rowId: string | null; startedAt: string; endedAt: string | null;
    pausedSeconds: number };
  export function isCallable(row: LiveRow): boolean;               // item && timed
  export function neighbourRowId(rows: LiveRow[], currentId: string | null,
    dir: 'next' | 'back', playedIds: ReadonlySet<string>): string | null;
  export function elapsedSeconds(s: RunOfShowLiveState, nowMs: number): number;
  export function itemRemainingSeconds(s: RunOfShowLiveState, rows: LiveRow[], nowMs: number): number | null;
  export function plannedEndMs(plannedStartMs: number | null, plannedMinutes: number | null,
    rows: LiveRow[]): number | null;
  export function projectedEndMs(s: RunOfShowLiveState, rows: LiveRow[], nowMs: number): number | null;
  export type Running = { state: 'ahead' | 'on' | 'behind'; seconds: number };
  export function running(projectedMs: number | null, plannedMs: number | null): Running | null;
  export type RowLiveStatus = 'done' | 'current' | 'next' | 'upcoming' | 'passive';
  export function rowLiveStatuses(rows: LiveRow[], s: RunOfShowLiveState,
    playedIds: ReadonlySet<string>): Map<string, RowLiveStatus>;
  export function actualSeconds(rowId: string, log: LiveLogEntry[], nowMs: number): number | null;
  export function planStrip(input: { anchor: string | null; plannedMinutes: number | null;
    rows: LiveRow[] }): { plannedStart: string | null; plannedLengthSeconds: number | null;
    plannedEnd: string | null; timedRows: number; timedTotalSeconds: number };
  ```

- [ ] **Step 1: Write the failing tests** in `live.test.ts`, one `it` per rule:
  - `isCallable`: false for section, note, and an item with `timed: false`.
  - `neighbourRowId` next skips section, note and untimed item (rows `[a item, n note, s section,
    u item untimed, b item]`: next of `a` is `b`); back of `b` is `a`; next of the last callable
    row is `null`; back of the first is `null`; with `currentId: null` next returns the first
    callable row not in `playedIds` and back returns the last callable row that is in `playedIds`
    (Review Focus 1).
  - `elapsedSeconds`: `currentStartedAt` 20:01:00, now 20:03:16, `pausedSeconds` 0 gives 136;
    with `pausedAt` 20:02:00 and now 20:05:00 gives 60 (frozen); with `pausedSeconds` 30 and not
    paused gives 106; idle or ended gives 0.
  - `itemRemainingSeconds`: current planned 270 (4:30), elapsed 136, gives 134 (the mockup's
    2:14); over time gives a negative number; no current row gives null.
  - `plannedEndMs`: start 19:30, plannedMinutes 135 gives 21:45; plannedMinutes null gives start +
    timed total; start null gives null.
  - `projectedEndMs`: now + max(remaining, 0) + the planned seconds of every callable row after the
    current one in position order; paused advances with now.
  - `running`: within 10 seconds either way is `on`; projected 21:46:20 vs planned 21:45:00 is
    `{ state: 'behind', seconds: 80 }`; earlier is `ahead`.
  - `rowLiveStatuses`: current is `current`; the next callable row is `next`; played callable rows
    before the current one are `done`; sections, notes and untimed rows are `passive`.
  - `actualSeconds`: sums every log entry for the row (Decision 5), an open entry counts up to now,
    minus each entry's `pausedSeconds`; a row never played gives null.
  - `planStrip`: anchor "19:30", plannedMinutes 135, rows totalling 2:11:00 with 24 callable rows
    gives `{ plannedStart: '19:30', plannedLengthSeconds: 8100, plannedEnd: '21:45',
    timedRows: 24, timedTotalSeconds: 7860 }`; no anchor gives null start and end.

- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow/live.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the exports in `live.ts`. Times are ISO strings parsed with `Date.parse`;
  `nowMs` is always passed in (no `Date.now()` inside). Planned seconds of a row reuse A0's rule
  (`durationSeconds ?? 0` for callable rows, 0 otherwise). Clock strings `HH:MM` wrap past midnight
  like `computeTimeline`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add pure live show math for run of show"`

### Task 2: Migration and pgTAP (`run_of_show_live`, log, RPCs, notes column)

**Files:**
- Create: `supabase/migrations/<timestamp>_run_of_show_live.sql` (`supabase migration new run_of_show_live`)
- Create: `supabase/tests/run_of_show_live.test.sql`
- Modify (only if it lists run of show tables by name): `delete_org` / `wipe_demo_org` (check with
  `grep -n run_of_show` on their latest definitions; they cascade today, so expect no change)

**Interfaces:**
- Produces (SQL):
  - `run_of_show_live(sheet_id uuid pk references run_of_show_sheets on delete cascade, org_id uuid not
    null references organizations on delete cascade, state text not null default 'idle' check in
    ('idle','live','paused','ended'), current_row_id uuid references run_of_show_rows on delete set
    null, current_started_at timestamptz, paused_at timestamptz, paused_seconds int not null default 0,
    show_started_at timestamptz, planned_start_at timestamptz, ended_at timestamptz, caller_user_id
    uuid references auth.users on delete set null, step_seq int not null default 0, keep_times boolean not null default true,
    run_id uuid, session smallint check (session between 1 and 3), last_activity_at timestamptz (set
    only by the start, step, pause, resume and take over RPCs; nothing else touches it), updated_at timestamptz not null
    default now())`.
  - `run_of_show_live_log(id uuid pk default gen_random_uuid(), run_id uuid not null, sheet_id uuid not
    null references run_of_show_sheets on delete cascade, org_id uuid not null references
    organizations on delete cascade, row_id uuid references
    run_of_show_rows on delete set null, title text not null, planned_seconds int not null,
    started_at timestamptz not null, ended_at timestamptz, paused_seconds int not null default 0)`,
    index on `(sheet_id, run_id, started_at)`.
  - `run_of_show_sheets.live_notes_column text null`.
  - RPCs, all `returns jsonb`, SECURITY DEFINER, `set search_path = public`, granted to
    `authenticated` only. The mutating ones raise `42501 run_of_show_forbidden` unless
    `can_edit_run_of_show(sheet.org_id)`; the two reads follow the Access rule below:
    `run_of_show_live_state(p_sheet uuid)` (readers: admin or producer of the org; returns the
    state or the idle default without inserting, plus `caller_name` joined from
    `profiles.display_name`),
    `run_of_show_is_live(p_sheet uuid) returns boolean` (see Cross-lane agreements),
    `start_run_of_show_live(p_sheet uuid, p_session smallint, p_keep_times boolean)`,
    `step_run_of_show_live(p_sheet uuid, p_expected_seq int, p_dir text)`,
    `pause_run_of_show_live(p_sheet uuid, p_expected_seq int)`,
    `resume_run_of_show_live(p_sheet uuid, p_expected_seq int)`,
    `end_run_of_show_live(p_sheet uuid, p_expected_seq int)`,
    `take_over_run_of_show_live(p_sheet uuid, p_expected_seq int)`,
    `set_run_of_show_live_notes_column(p_sheet uuid, p_key text)` (returns void).
  - Result shape of every live RPC:
    `{ "ok": bool, "reason": null | "stale" | "not_caller" | "not_live" | "already_live" |
    "no_rows" | "no_next" | "no_back", "state": <row as snake_case json>, "server_now": timestamptz }`.
    `state` is built by one private helper `run_of_show_live_json(p_sheet)` that adds `caller_name`.

- Access rule: `run_of_show_live_state` and `run_of_show_is_live` are reads: admin or producer of
  the org (same as the SELECT policy), with or without the edit right, and only while the
  `run_of_show` entitlement is on (`42501` otherwise; pgTAP case for both reads). Every other RPC needs
  `can_edit_run_of_show`.

- [ ] **Step 1: Write the failing pgTAP file** following `supabase/tests/run_of_show_settings.test.sql`
  for fixtures (two orgs, admin, producer with and without `producer_can_edit_run_of_show`, a booked
  artist, anon, a sample org). Tests:
  - tables exist with RLS on, `org_isolation` restrictive, `zz_sample_readonly_guard` attached, and
    `run_of_show_live` is in `supabase_realtime` while `run_of_show_live_log` is not.
  - `authenticated` has no INSERT, UPDATE or DELETE privilege on either table; admin and producer of
    the org can SELECT; the booked artist, a member of another org and anon select zero rows.
  - the two read RPCs answer a producer without the edit right and raise `42501` for another org's
    admin, the artist and anon; every mutating RPC raises `42501` for a producer without the right, another org's admin, the artist and
    anon; and raises `42501` when the entitlement is off.
  - start: from idle sets `live`, `run_id` new, `step_seq` 1, current = first callable row, one open
    log row with the title snapshot and planned seconds, `caller_user_id` = caller, and
    `run_of_show_live_state` returns `caller_name` from `profiles.display_name`; deleting the caller's
    auth user nulls `caller_user_id`; `run_of_show_is_live` is true while live or paused, false
    otherwise; `planned_start_at` = show date + session time at Europe/Berlin when the
    show date is today in Berlin, else `now()`; from `live` returns `ok false, already_live`; with no
    callable rows returns `no_rows`; from `ended` starts a new `run_id`.
  - step next: closes the open log row and opens one for the next callable row, skipping a section,
    a note and a row with `timed = false`; resets `current_started_at` and `paused_seconds`; bumps
    `step_seq`. A call with the old seq returns `ok false, stale` and the unchanged state. A step by a
    different editor returns `not_caller`. Next on the last callable row returns `no_next`; back on the
    first returns `no_back`.
  - reorder while live: after `reorder_run_of_show_rows` puts row C right after the current row, next
    goes to C (Review Focus 2).
  - deleted current row: delete it, `current_row_id` is null, next goes to the first callable row not
    yet logged in this run, back to the last logged row still on the sheet (Review Focus 1).
  - pause sets `paused_at`; resume adds the paused span to `paused_seconds` on both the live row and
    the open log row; pause when paused returns `not_live`; each bumps `step_seq`; next while paused
    adds the paused span to the closing log row and leaves the state `paused` with the new row's
    `paused_at` = now and `paused_seconds` 0; end while paused adds the paused span to the closing
    log row (Review Focus 5, Decision 9).
  - take over in `idle` or `ended` returns `not_live`.
  - two `start` calls on an idle sheet in two sessions (use `dblink` if the harness has it, else two
    sequential calls asserting the second sees `already_live`): exactly one `ok true`.
  - abandoned run (Decision 11): with `last_activity_at` set 13 hours back in the fixture (a plain
    UPDATE works because no trigger writes that column), `run_of_show_is_live` is false
    and `start` succeeds with a new `run_id`, closing the old open log row.
  - end: closes the open log row, `state = 'ended'`, `ended_at` set; with `keep_times = false` it
    deletes every log row of that `run_id`.
  - take over: sets caller to the new editor and bumps `step_seq`, so the previous caller's next
    with the old seq returns `stale`.
  - `set_run_of_show_live_notes_column`: accepts a visible department column key, refuses a
    built-in key, an unknown key and a hidden column with `22023 run_of_show_unknown_column`, accepts
    null. Removing the picked column with `remove_run_of_show_column` nulls `live_notes_column`;
    hiding it keeps it.
  - sample org: start raises `sample_read_only`.

- [ ] **Step 2: Run** pgTAP (`supabase test db`, or the no-Docker PG16 recipe in project notes).
  Expected: FAIL, relations do not exist.

- [ ] **Step 3: Write the migration.** Order: column, tables, indexes, org_id derive trigger on both
  tables (copy `derive_org_id_for_run_of_show_share_link` shape, deriving from the sheet), RLS +
  policies (SELECT only, `has_org_role` admin or producer), revoke DML from `authenticated` and
  `anon`, `org_isolation`, `zz_sample_readonly_guard`, `update_updated_at_column` trigger on
  `run_of_show_live`, realtime publication for `run_of_show_live`, a BEFORE UPDATE trigger on
  `run_of_show_sheets` that nulls `live_notes_column` when its key is no longer in `columns` (this
  covers removal without editing `remove_run_of_show_column`), then the RPCs. Each mutating RPC:
  1. read the sheet's `org_id`, check `can_edit_run_of_show`, raise `42501` otherwise;
  2. `insert into run_of_show_live (sheet_id, org_id) ... on conflict do nothing`, then
     `select ... for update` the live row (lock order: the live row first; the only other locks are the
     `FOR KEY SHARE` row locks Postgres takes for the log row's foreign key, which editor RPCs never
     wait on in the other direction while holding a row lock; add a pgTAP case that a reorder and a
     step in sequence both succeed);
  3. return `ok false` with the reason and the current state for a stale seq, a non-caller (except
     start and take over) or a wrong state; otherwise apply, `step_seq := step_seq + 1`, return
     `ok true`.
  Neighbour selection in SQL mirrors `neighbourRowId` from Task 1: callable = `kind = 'item' and
  timed`, ordered by `position`; from a null current, next = first callable row whose id is not in
  this run's log, back = last logged row still present.

- [ ] **Step 4: Copy carries `live_notes_column`.** Check `git log origin/main --
  supabase/migrations` for A1. If A1 has merged, redefine `copy_run_of_show` from its latest body,
  adding `live_notes_column` to the copied fields (null when the key is not in the copied columns),
  with a pgTAP case. If A1 is still open, message the Lane A thread that B1 redefines
  `copy_run_of_show` and A1 must rebase on it, then do the same from the body on `main`.

- [ ] **Step 5: Lane C touch points.** Apply the Lane C items under Cross-lane agreements that match
  whether C1 (PR 429) is on `main`, with a pgTAP case for the checkpoint row and for restore refusing
  `run_of_show_live` while live.

- [ ] **Step 6: Run** pgTAP again. Expected: PASS, including the existing run of show test files.
- [ ] **Step 7: Commit** `git commit -m "add run of show live state, log and rpcs"`

### Task 3: Data layer and hooks

**Files:**
- Create: `src/data/runOfShowLive.ts`, `src/data/runOfShowLive.test.ts`
- Create: `src/hooks/useRunOfShowLive.ts`, `src/hooks/useRunOfShowLive.test.tsx`
- Create: `src/hooks/useLiveCallerPresence.ts`, `src/hooks/useLiveCallerPresence.test.tsx`
- Modify: `src/lib/runOfShow/errors.ts` (+ `errors.test.ts`) only for the new hard errors

**Interfaces:**
- Consumes: Task 1 types; Task 2 RPC names and result shape.
- Produces:
  ```ts
  // data
  export type LiveRpcReason = 'stale'|'not_caller'|'not_live'|'already_live'|'no_rows'|'no_next'|'no_back';
  export type LiveRpcResult = { ok: boolean; reason: LiveRpcReason | null;
    state: RunOfShowLiveState; serverNow: string };
  export function fetchRunOfShowLiveState(client, sheetId: string): Promise<LiveRpcResult>;
  export function startRunOfShowLive(client, a: { sheetId: string; session: 1|2|3|null; keepTimes: boolean }): Promise<LiveRpcResult>;
  export function stepRunOfShowLive(client, a: { sheetId: string; expectedSeq: number; dir: 'next'|'back' }): Promise<LiveRpcResult>;
  export function pauseRunOfShowLive / resumeRunOfShowLive / endRunOfShowLive / takeOverRunOfShowLive(
    client, a: { sheetId: string; expectedSeq: number }): Promise<LiveRpcResult>;
  export function fetchRunOfShowLiveLog(client, a: { sheetId: string; runId: string }): Promise<LiveLogEntry[]>;
  export function setRunOfShowLiveNotesColumn(client, a: { sheetId: string; key: string | null }): Promise<void>;
  // hooks
  export function useRunOfShowLive(sheetId: string | null, enabled: boolean): {
    live: RunOfShowLiveState | null; offsetMs: number; isLoading: boolean;
    log: LiveLogEntry[]; act: (a: LiveAction) => Promise<LiveRpcResult | null>; pending: boolean };
  export type LiveAction = { kind: 'start'; session: 1|2|3|null; keepTimes: boolean }
    | { kind: 'step'; dir: 'next'|'back' } | { kind: 'pause' } | { kind: 'resume' }
    | { kind: 'end' } | { kind: 'takeOver' };
  export function useServerNow(offsetMs: number, intervalMs?: number): number; // default 250
  export function useLiveCallerPresence(sheetId: string | null, live: RunOfShowLiveState | null,
    meUserId: string | null): { callerOnline: boolean; absentSeconds: number | null };
  ```
- Query keys: `['run-of-show', 'live', sheetId]` and `['run-of-show', 'live-log', sheetId, runId]`
  (inside the existing `['run-of-show']` domain).

- [ ] **Step 1: Write failing tests.**
  - data (`supabaseFake.ts`): each function calls the right RPC with snake_case args and maps the
    jsonb to camelCase; an RPC error is rethrown; `ok false` is returned, not thrown.
  - `useRunOfShowLive`: `offsetMs` = `serverNow` minus the request midpoint `(t0 + t1) / 2` (a 90
    second skew with a 200 ms round trip gives 90000, Review Focus 3); a realtime INSERT or UPDATE for this sheet refetches the state
    RPC (the payload has no caller name) and the log; the channel filter is `sheet_id=eq.<id>` for INSERT and UPDATE only, never
    DELETE; `act({kind:'step'})` sends the current `stepSeq`; a `stale` result replaces `live`
    without throwing; nothing subscribes when `enabled` is false.
  - `useLiveCallerPresence`: the caller's own client tracks `{ user_id }`; another client with the
    caller present reports `callerOnline true`; after the caller leaves, `absentSeconds` counts up
    from the leave (fake timers) and from mount when the caller was never seen; `absentSeconds` is
    null while not live.
- [ ] **Step 2: Run** `npx vitest run src/data/runOfShowLive.test.ts src/hooks/useRunOfShowLive.test.tsx src/hooks/useLiveCallerPresence.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** RPCs not yet in generated types go through a local pending-RPC cast like
  `callPendingRpc` in `src/data/runOfShow.ts` (comment: delete at the next types regen). Realtime
  channel `rt-run-of-show-live-<sheetId>`; presence channel `run-of-show-live:<sheetId>` with
  `config.presence.key = userId` (advisory, Decision 12), `track()` only while `live.callerUserId === meUserId` and state is
  `live` or `paused`. Mutations write the returned state with `setQueryData`, never invalidate the
  sheet. Hard errors map through `toRunOfShowError` and toast; `ok false` reasons do not toast here
  (Task 7 owns the visible handling).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add run of show live data access and hooks"`

### Task 4: Plan strip

**Files:**
- Create: `src/components/runOfShow/live/PlanStrip.tsx`, `PlanStrip.test.tsx`
- Modify: `src/components/runOfShow/RunOfShowHeader.tsx` (replace `<TotalVsPlan>` with
  `<PlanStrip>`; keep `TotalVsPlan.tsx` only if another caller uses it, else delete it)
- Modify: `src/i18n/locales/{en,de}/runOfShow.json`

**Interfaces:**
- Consumes: `planStrip`, `formatDuration`.
- Produces: `PlanStrip(props: { anchor: string | null; plannedMinutes: number | null; rows: LiveRow[];
  totalSeconds: number; delta: ReturnType<typeof planDelta> })`.

- [ ] **Step 1: Failing test:** renders the four cells "Planned start" `19:30`, "Planned length"
  `2:15:00`, "Planned end" `21:45`, "Rows" `24 timed`, then the pill "4:00 under plan" in the
  `confirmed` tone and "Rows add up to 2:11:00"; over plan uses the `risk` tone; no anchor shows
  "Not set" for start and end; no planned length shows "Not set" and "No planned length". Every
  number is inside a `Metric` (query by `data-slot` or role the `Metric` primitive exposes).
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/live/PlanStrip.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `Card`, `Metric`, `StatusPill` (tone from `TONES`); grid of four
  cells plus the wider pill cell as in the Main artboard; stacks to two columns below `md`.
  EN keys under `plan.*`: `start` "Planned start", `length` "Planned length", `end` "Planned end",
  `rows` "Rows", `timedRows` "{{count}} timed", `notSet` "Not set", `addsUp` "Rows add up to
  {{duration}}", `under` "{{duration}} under plan", `over` "{{duration}} over plan", `on` "On plan",
  `noPlan` "No planned length". DE: "Geplanter Beginn", "Geplante Länge", "Geplantes Ende",
  "Zeilen", "{{count}} mit Zeit", "Nicht gesetzt", "Zeilen ergeben {{duration}}", "{{duration}} unter
  Plan", "{{duration}} über Plan", "Im Plan", "Keine geplante Länge".
- [ ] **Step 4: Run** it plus `src/components/runOfShow/RunOfShowHeader.test.tsx`. Expected: PASS
  (update header tests that asserted `TotalVsPlan` text).
- [ ] **Step 5: Commit** `git commit -m "show the plan strip in the run of show header"`

### Task 5: Go live and the rehearsal dialog

**Files:**
- Create: `src/components/runOfShow/live/GoLiveButton.tsx`, `GoLiveButton.test.tsx`
- Modify: locales

**Interfaces:**
- Consumes: `useRunOfShowLive().act`, `berlinDateKey` from `src/lib/dates.ts`.
- Produces: `GoLiveButton(props: { dateIso: string; session: 1|2|3|null; hasCallableRows: boolean;
  act: (a: LiveAction) => Promise<LiveRpcResult | null>; pending: boolean; now?: () => Date })`.

- [ ] **Step 1: Failing tests:** on the show day (Berlin) a click calls
  `act({ kind: 'start', session, keepTimes: true })` with no dialog; on another day it opens the
  dialog "Go live for a rehearsal?" with the date in the body and the checkbox "Don't keep the times
  from this run" checked; "Go live now" calls `act` with `keepTimes: false`, unchecked gives `true`;
  "Cancel" calls nothing; the button is disabled with no callable rows; an `already_live` result
  closes the dialog and does not toast.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/live/GoLiveButton.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `Button` (primary, play icon) and `AlertDialog` + `Checkbox`. Copy
  (EN, under `live.*`): `goLive` "Go live", `rehearsal.title` "Go live for a rehearsal?",
  `rehearsal.body` "This {{show}} is on {{date}}. Going live today starts the clock now, records times
  and shows the live row to everyone following the sheet.", `rehearsal.dontKeep` "Don't keep the
  times from this run", `rehearsal.confirm` "Go live now", `cancel` "Cancel". DE in Du-form:
  "Live gehen", "Live gehen für eine Probe?", "Diese {{show}} ist am {{date}}. Wenn Du heute live
  gehst, startet die Uhr jetzt, Zeiten werden erfasst und alle, die dem Ablauf folgen, sehen die
  aktuelle Zeile.", "Zeiten dieses Durchlaufs nicht behalten", "Jetzt live gehen", "Abbrechen".
  Use the vocabulary variable for the show noun per `vocabularyLint.test.ts`; DE article via the
  `_production` / `_staffing` sibling pattern if the lint asks for it.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add go live with a rehearsal prompt"`

### Task 6: Live bar

**Files:**
- Create: `src/components/runOfShow/live/LiveBar.tsx`, `LiveBar.test.tsx`
- Modify: locales

**Interfaces:**
- Consumes: Task 1 math, `useServerNow`, `LiveAction`.
- Produces: `LiveBar(props: { showTitle: string; live: RunOfShowLiveState; rows: LiveRow[];
  cellsByRow: Map<string, Record<string,string>>; notesKey: string | null; plannedMinutes: number|null;
  offsetMs: number; isCaller: boolean; act: (a: LiveAction) => Promise<LiveRpcResult | null>;
  pending: boolean; onTakeOver: () => void })`. Task 8 fills `onTakeOver`.

- [ ] **Step 1: Failing tests** (fake timers, fixed server time 20:03:16):
  - top line: "Live" pill, "{{show}} · Session 1 · called by Anna K.", "Projected end 21:46:20",
    "Planned end 21:45:00", "Now 20:03:16"; paused shows a "Paused" pill instead of "Live".
  - countdown `2:14` for 4:30 planned and 2:16 elapsed, "Now, left of 4:30", title "Aerial duet",
    notes line "Rig check done, haze low" from `cellsByRow` + `notesKey`, no notes line when
    `notesKey` is null or the cell is empty.
  - running pill "1:20 behind" in the `waiting` tone; ahead uses `confirmed`; an item past its time
    shows `+0:12` counting up in the `risk` tone.
  - "Up next: Act one main block, 45:00"; nothing when there is no next callable row.
  - caller sees Back, Pause (Resume when paused), End show and Next; Next disabled on the last
    callable row, Back on the first; Next calls `act({kind:'step',dir:'next'})`.
  - keys Space and ArrowRight step next, ArrowLeft back, `p` pauses or resumes, only when focus is
    inside the bar (a key on `document.body` does nothing; a key inside an input in the bar does
    nothing); a key whose target is a button, link or input is left to that element (Space on a
    focused Pause button pauses once and does not also step).
  - non-caller sees no Next, Back, Pause or End and sees "Take over calling".
  - "Open timer" is not rendered in B1 (the timer page is B2).
  - End show (Decision 7) opens "End the show?" and only "End show" in the dialog
    calls `act({kind:'end'})`.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/live/LiveBar.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** as a `section` with `aria-label` "Live show", the dark band of the Live
  artboard built from existing tokens (pick the darkest accent surface token in `src/index.css`; if
  none fits, add one semantic token there and say so in the PR). Countdown is a large `Metric`.
  `aria-live="polite"` only on the current title, never on the ticking countdown. Shortcut hints as
  in the artboard ("Space or → next", "← back", "P pause") and the line "Editing stays on. Changes
  reach the crew right away." DE: "Leertaste oder → weiter", "← zurück", "P Pause", "Bearbeiten
  bleibt an. Änderungen sind sofort bei der Crew."
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the run of show live bar"`

### Task 7: Live row states in the grid, stale steps

**Files:**
- Modify: `src/components/runOfShow/GridRow.tsx`, `RunOfShowGrid.tsx`, `RunOfShowGrid.test.tsx`
- Create: `src/components/runOfShow/live/useStaleStepToast.ts`, `useStaleStepToast.test.tsx`

**Interfaces:**
- Consumes: `rowLiveStatuses`, `actualSeconds`, `elapsedSeconds`.
- Produces: `RunOfShowGrid` gains optional `live?: { statuses: Map<string, RowLiveStatus>;
  progress: number /* 0..1 for the current row */; actual: Map<string, number> }`. `GridRow` gains
  `liveStatus?: RowLiveStatus; progress?: number; actualSeconds?: number | null`.
  `useStaleStepToast(meUserId: string | null): (before: RunOfShowLiveState, result: LiveRpcResult,
  undo: () => void) => void`.

- [ ] **Step 1: Failing tests:**
  - grid with `live`: done rows carry `data-live="done"`, muted, with the actual length and the
    difference under the planned length ("15:40 · +0:40" in `waiting`, "8:15 · 0:15 early" in
    `confirmed`); the current row has a "Now" chip and a fill whose width is `progress`; the next
    callable row has an "Up next" chip; sections, notes and untimed rows show no chip; editing a
    cell in the current row still works; without `live` the grid renders exactly as before.
  - `useStaleStepToast`: a `stale` result whose new state's `callerUserId` differs from me and whose
    `currentRowId` changed shows "{{name}} moved to {{title}} a moment before you. Your press was not
    counted." with the action "Undo that step" that calls `undo`; a `stale` from my own second device
    or a pause shows nothing; `not_caller` shows nothing (Task 8 handles it).
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/RunOfShowGrid.test.tsx src/components/runOfShow/live/useStaleStepToast.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Chips are `StatusPill` (`accent` tone for Now and Up next). Fill is an
  absolutely positioned `bg-accent-tint` layer with inline `width` percentage (a computed value, not a
  raw design value). Toast through `sonner` with `action`. DE: "{{name}} ist kurz vor Dir zu {{title}}
  gesprungen. Dein Klick wurde nicht gezählt.", "Diesen Schritt rückgängig machen", "Jetzt", "Als
  Nächstes", "{{duration}} früher".
- [ ] **Step 4: Run** it. Expected: PASS. Also run `gridKeyboard.test.ts` unchanged.
- [ ] **Step 5: Commit** `git commit -m "show live row states in the run of show grid"`

### Task 8: Take over calling

**Files:**
- Create: `src/components/runOfShow/live/CallerBanner.tsx`, `CallerBanner.test.tsx`
- Modify: locales

**Interfaces:**
- Consumes: `useLiveCallerPresence`, `act({kind:'takeOver'})`.
- Produces: `CallerBanner(props: { live: RunOfShowLiveState; meUserId: string; currentTitle: string |
  null; absentSeconds: number | null; wasCaller: boolean; onTakeOver: () => void })`.

- [ ] **Step 1: Failing tests:** for a non-caller with `absentSeconds` 40: amber banner "{{name}}'s
  screen stopped answering 40 s ago. The show is still on Aerial duet." with "Take over calling";
  nothing under 30 seconds; for the previous caller (`wasCaller` true, caller now someone else):
  accent note "{{name}} is calling the show now. Ask them to hand back, or follow along."; nothing
  for the current caller.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/live/CallerBanner.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `Alert` styled through `TONES.waiting` and `TONES.accent`; seconds
  as a `Metric`. `wasCaller` is tracked in the page: true once this user was `callerUserId` during
  the current `runId`. DE: "Der Bildschirm von {{name}} antwortet seit {{seconds}} s nicht. Die
  {{show}} läuft noch bei {{title}}." (or the vocabulary-safe wording the lint accepts), "Calling
  übernehmen", "{{name}} ruft die {{show}} jetzt. Bitte um Rückgabe oder folge einfach mit." Check
  the DE wording against `vocabularyLint` and `copyLint`.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "let an editor take over calling the show"`

### Task 9: "Show while calling" in the column menu

**Files:**
- Modify: `src/components/runOfShow/ColumnMenu.tsx`, `ColumnMenu.test.tsx`,
  `src/data/runOfShow.ts` types (`RunOfShowSheet` gains `live_notes_column: string | null` until regen),
  locales

**Interfaces:**
- Consumes: `setRunOfShowLiveNotesColumn`.
- Produces: `ColumnMenu` gains `isLiveNotes: boolean` and `onToggleLiveNotes: () => void`, shown only
  for department columns that are visible.

- [ ] **Step 1: Failing tests:** a visible department column's menu shows "Show while calling"; when
  it is the picked column the item reads "Stop showing while calling" with a check; a hidden
  department column and every built-in (A1) show neither; clicking calls the handler.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/ColumnMenu.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement**, wiring the mutation in `RunOfShowGrid` (invalidate `['run-of-show']`).
  DE: "Beim Calling zeigen", "Beim Calling nicht mehr zeigen".
- [ ] **Step 4: Vocabulary lint.** "Show while calling" uses "show" as a verb, which
  `src/i18n/vocabularyScan.ts` would flag. Add `/\bShow while calling\b/g` to `IGNORE` with a
  comment ("a verb, not the show entity"), plus a `vocabularyLint` case that "Show while calling"
  passes and "End show" still fails.
- [ ] **Step 5: Run** it with `npx vitest run src/components/runOfShow/ColumnMenu.test.tsx src/i18n`. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "pick a notes column to show while calling"`

### Task 10: Phone caller layout

**Files:**
- Create: `src/components/runOfShow/live/CallerPhone.tsx`, `CallerPhone.test.tsx`
- Modify: locales

**Interfaces:**
- Consumes: same inputs as `LiveBar` plus `onViewSheet: () => void`.
- Produces: `CallerPhone(props: Omit<LiveBarProps,'onTakeOver'> & { onViewSheet: () => void })`.

- [ ] **Step 1: Failing tests:** shows "Live", the show title, the clock, "Running" with "1:20
  behind" and "Projected end", "Now" with the current title, its artists, the notes card ("Notes"
  label, value), the countdown, a progress bar at the elapsed share, "Left of 4:30 · started
  20:01:00", the "Up next" card with title, its notes small and its length, Back, Pause and a large
  Next, and the links "View sheet" and "End show"; Next calls `act`; "View sheet" calls
  `onViewSheet`; no notes card when the notes key is null.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/live/CallerPhone.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** full height (`min-h-dvh`), same dark surface token as the live bar,
  touch targets at least 44 px (56 px buttons per artboard via existing `Button` sizes plus
  `className`). Progress uses the `Progress` primitive.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the phone show caller layout"`

### Task 11: Page wiring, Trust, privacy, help

**Files:**
- Modify: `src/pages/RunOfShowPage.tsx` (+ a new `src/pages/RunOfShowPage.live.test.tsx`)
- Modify: `src/lib/trust/facts.ts`, `docs/legal/privacy-policy.en.md`, `docs/legal/privacy-policy.de.md`
- Modify: `src/lib/help/items.ts` (EN + DE)
- Modify: `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md` (record Decisions 1 to 12
  once Stefan answers)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Failing page test** (fake hooks via `renderWithProviders`): an editor sees the plan
  strip and Go live; while `live.state` is `live` the live bar replaces the plan strip and the grid
  gets `live` props; on a phone width (`useIsMobile` true) the caller sees `CallerPhone`, "View sheet"
  shows the page with the live bar, and a non-caller on a phone sees the normal page; a reader
  (`canEdit` false) sees neither Go live nor the live bar; `ended` shows the plan strip again; the
  live query and presence are disabled when `canEdit` is false.
- [ ] **Step 2: Run** `npx vitest run src/pages/RunOfShowPage.live.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Wire it.** `useRunOfShowLive(sheet?.id ?? null, canEdit)`, `useServerNow`,
  `useLiveCallerPresence`; `LiveRow[]` from `view.rows` (with A0's `timed`); `notesKey` =
  `sheet.live_notes_column` when that column is visible. Header actions gain `GoLiveButton` while not
  live. Session for start = the picked session when the date has session times, else null.
- [ ] **Step 4: Trust and privacy.** Add a retention row after "Run of show sheets":
  `item: "Run of show live log"`, `period: "Life of the show date"`, basis "Applied by the database:
  the times recorded while a show is live are deleted with the sheet, and a rehearsal that does not
  keep its times is deleted when it ends (or at the next Go live if it was left running, Decision
  11). No scheduled job deletes them. Row titles are kept as
  typed, so a name typed into a title is not removed when that person's record is deleted." with a code comment naming
  the migration. Add the matching bullet to both privacy policies (section 7 run of show bullet) so
  `facts.privacy.test.ts` passes.
- [ ] **Step 5: Help.** New producer entry next to P4.10 (id `P4.13`, surface "Run of show · Live",
  updated `2026-12-16`): what Go live does, rehearsal times, Next skipping sections, notes and rows
  left out of timing, take over calling, "Show while calling". EN and DE, Du-form, vocabulary
  variables. Page mini: unchanged ("No mini change": the page and its steps are the same).
- [ ] **Step 6: Run** `npx vitest run src/pages src/lib/trust src/lib/help src/i18n`. Expected: PASS.
- [ ] **Step 7: Commit** `git commit -m "wire live show calling into the run of show page"`

### Task 12: Verify and open the PR

- [ ] **Step 1:** `npm run verify:fast` (lint at zero warnings, three typechecks, build, unit +
  coverage, Deno). Expected: green.
- [ ] **Step 2:** pgTAP: every run of show test file plus `sample_readonly_guard.test.sql`.
- [ ] **Step 3:** Manual check with the local stack (if available): two browsers as admin and
  producer, Go live, Next from both, close the caller's tab, take over after 30 s, phone width.
  Otherwise say in the PR it was not run.
- [ ] **Step 4:** Open the PR against `main`: title "Run of show: live show calling (B1)"; body lists
  Decisions 1 to 12, "No system map impact (no trigger, cron or function)", "No mini change", the
  public link item ("No public link impact: share links and the view function are untouched in B1"),
  and that `RunOfShowGrid.tsx` / `ColumnMenu.tsx` may conflict with A1.
