# Run of show A0: leave out of timing, date card button

Roadmap item A0 of `2026-12-16-run-of-show-phase-2-roadmap.md`. Spec sections "Leave out of
timing" and "Date card button" of `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`.
Approved mockup: cards 4 and 5 of https://claude.ai/artifact/WdzQDtmeiHr3ABra9CgyhY.
Ships dark behind `run_of_show`. Test first in every task.

## Contracts shared by the tasks

Data layer (`src/data/runOfShow.ts`):

```ts
// Rows gain `timed` (boolean, default true). Until types.ts is regenerated the row type is
// extended locally: RunOfShowRow & { timed?: boolean } read as `timed !== false`.
export async function setRunOfShowRowTimed(client, args: { rowId: string; timed: boolean }): Promise<void>;
// rpc set_run_of_show_row_timed(p_row, p_timed); raises run_of_show_timed_not_item for a section or note.

export interface RunOfShowSheetSummary {
  showDateId: string;
  rowCount: number;      // all rows
  totalSeconds: number;  // timed item rows only
  untimedCount: number;  // item rows left out of timing
}
export async function fetchRunOfShowSheetSummaries(client, showDateIds: string[]): Promise<RunOfShowSheetSummary[]>;
// rpc run_of_show_sheet_summaries(p_show_date_ids uuid[]); empty input makes no call.
```

Hooks (`src/hooks/useRunOfShow.ts` / new `src/hooks/useRunOfShowSummaries.ts`):
`useSetRunOfShowRowTimed(showDateId)` (same invalidation as the duration mutation) and
`useRunOfShowSummaries(showDateIds, { enabled })`, key `['run-of-show', 'summaries', sortedIds]`,
enabled only when `useFeature('run_of_show')` and the viewer is admin or producer.

Timing (`src/lib/runOfShow/timing.ts`): `TimedRowInput.timed?: boolean` (missing = true).
An item with `timed === false` gets the offset and clock of its position but does not add to
the offset of later rows and is left out of `totalSeconds`. New `untimedCount(rows)`.
This is the one definition of "timed": view model, public view, share page, exports and later
live mode all go through it.

Public snapshot: rows gain `timed: boolean`; `SNAPSHOT_VERSION` becomes "2"; the payload guard
test pins the new key. The Deno type and its hand mirror in `src/data/runOfShow.ts` change together.

## Task 1: database

Migration `supabase/migrations/20261216170000_run_of_show_timed.sql` (new file, never edit old ones):

1. `alter table run_of_show_rows add column timed boolean not null default true`.
2. `set_run_of_show_row_timed(p_row uuid, p_timed boolean)`: security invoker, same shape as
   `set_run_of_show_row_duration` (row lock first, 42501 `run_of_show_forbidden` when not
   found, 22023 `run_of_show_timed_not_item` for non-items, 22023 `run_of_show_timed_required`
   for null). Grants as the duration RPC.
3. `set_run_of_show_row_kind` redefined: a row that stops being an item gets `timed = true`
   (so a later switch back to item never revives a stale flag).
4. `copy_run_of_show` redefined from `20261215184315_run_of_show_copy.sql` with `timed` copied.
5. `run_of_show_sheet_summaries(p_show_date_ids uuid[])` returns table
   `(show_date_id uuid, row_count int, total_seconds int, untimed_count int)`: security
   invoker so the sheet and row read policies and `org_isolation` apply per id, plus an explicit
   `is_feature_enabled(s.org_id, 'run_of_show')` (the staff read policy does not check it).
   Dates without a sheet return no row. At most 500 ids (22023 `run_of_show_too_many_ids`).
   Grant to authenticated only.

pgTAP `supabase/tests/run_of_show_timed.test.sql`: column default; RPC flips an item, refuses a
section, refuses a viewer without the edit right and a producer of another org; kind change resets
the flag; copy carries it; summaries: counts and timed total, entitlement off returns nothing,
another org's id returns nothing, unbooked artist and anon get nothing, booked artist with
artist access gets their date.

## Task 2: timing and the grid

- `timing.ts` rule and tests (left-out row keeps its clock, does not push, excluded from total).
- View model and `publicViewRows` carry `timed`; `RunOfShowViewRow.timed: boolean`.
- Row menu: "Leave out of timing" / "Count in timing" on item rows only.
- Grid, read table, date tab, share page: a left-out row shows its length dimmed with a line
  through and a "Not timed" pill, and its clock dimmed. Footer total line adds
  "1 row not timed" when any.
- CSV adds a "Timed" yes/no column after the length; PDF shows the marker under the length.
- `run-of-show-view` selects and returns `timed`.

## Task 3: date card button

Secondary button, never primary. Label: "Create run of show" when the date has no sheet or zero
rows and the viewer can edit; "Edit run of show" with rows and the edit right; "View run of
show" for readers once rows exist; nothing for a reader before rows exist. Opens
`runOfShowPath(dateId)` (the page shows Start from on an empty sheet already).

- Day detail rail card (`DayDetail`, producer role): a "Run of show" status line per entry
  ("Not started", or "14 rows · 1:42:00 · on plan / 3:00 over plan / 3:00 under plan"), and
  the button stacked under the primary as in the mockup. With several dates on one day, each
  status line carries its own small button.
- Agenda lens row: small button left of the row action.
- Waiting on you card: small button after the group's action.
Copy in `bookings` (`calendar.runOfShow.*`), EN and DE, no dashes, Du.

## Verification

`npx vitest run` on touched tests, the three type checks, `npm run lint`, Deno tests for
`run-of-show-view`, pgTAP for the new file. Help: one line in the run of show help entry about
leaving a row out of timing (EN and DE). Page mini: no change.
