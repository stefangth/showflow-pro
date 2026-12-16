# Run of show, phase 2: build roadmap

Spec: `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`.
Gate: no PR below starts building until Stefan approves the mockup card it implements.
Each PR gets its own detailed task plan (`docs/superpowers/plans/2026-12-16-run-of-show-<name>.md`)
written by the thread that builds it, test-first, and ships dark behind `run_of_show`.

## Lanes

Three lanes can run as parallel threads because they touch different tables and files.
Inside a lane, PRs stack in order. Migrations in different lanes must not edit the same
function; where two lanes touch the same file (`RunOfShowGrid.tsx`, `run-of-show-view`,
`ShareRunOfShowDialog.tsx`), the later PR rebases on the earlier one.

```
Lane A (grid + sharing)   A0 ──> A1 ──> A2
Lane B (live)             B1 ──> B2 ──> B3     (B1 needs A0; B2 needs A2)
Lane C (library/content)  C1 ──> C2 ──> C3 ──> C4 ──> C5
                                       (C5 needs A2, C1 and C4 merged: hashed tokens, snapshot shape, cell value shape)
Release                   R (after all)
```

| PR | Lane | Scope | Migration | Edge | Depends on |
|---|---|---|---|---|---|
| A0 | A | "Leave out of timing" (`rows.timed`, timing.ts, export); date card button on all three cards + `run_of_show_sheet_summaries` | yes | view fn skips untimed in totals | none |
| A1 | A | Built-in columns rename/hide/reset/resize (`builtin_columns`, RPC, settings `builtin`), keyboard fix, labels into read view, date tab, PDF, CSV, share | yes | view fn reads builtin labels | A0 |
| A2 | A | Share link name + per-link columns + `link_update`; token hashing (its own migration, separate from the columns backfill, so each rolls back alone; help and changelog lines about links that can no longer be copied ship in A2 itself); `kind` and `share_files` columns added now (ops rejects other kinds until B2; `share_files` unused until C5) | yes | ops + view | A1 |
| B1 | B | Plan strip; `run_of_show_live` + log tables, RPCs, realtime + presence; live bar, row states, keyboard, take over, rehearsal dialog; phone caller layout; Trust retention row for the live log in the same PR. Conflicts with A1 in `RunOfShowGrid.tsx`, `gridKeyboard.ts` and the header: rebase on A1 if it merges first | yes | none | A0 (timed rows) |
| B2 | B | Follow view in date tab, artist full view and share page (5 s polling while live, ETag incl. live row); speaker timer page + timer link kind (removes A2's `invalid_kind` rejection); route test that `/run-of-show/share/:token` and `/run-of-show/:showDateId/timer` never misroute. Conflicts with A2 in `run-of-show-view` and `ShareRunOfShowDialog.tsx`: B2 starts after A2 merges | small | view fn | B1, A2 |
| B3 | B | Actual vs planned view + export with actual times | no | none | B1 |
| C1 | C | Version history: versions table, session trigger, checkpoints, save, preview, restore, prune job, privacy/trust rows | yes | cron | A1 (snapshot shape includes builtin + timed) |
| C2 | C | Templates (+ Settings > Templates, default per show) and segments | yes | none | C1 (checkpoint on apply) |
| C3 | C | CSV import wizard + `import_run_of_show_rows` | yes | none | C1 |
| C4 | C | Rich text subset, shared renderer, plain-text limits | yes (check change) | view fn passes text through unchanged | A1 |
| C5 | C | Cell images + Files panel, bucket, share files switch, snapshot shape gains file ids, orphan image prune | yes | ops + view + cron | A2, C1, C4 |
| R | | Help center, page mini check, system map, Trust facts, changelog, version bump | no | no | all |

## Parallel start (once approved)

1. Thread "Run of show columns and date button" builds A0, then A1.
2. Thread "Run of show live show calling" writes the B1 plan right away (no file overlap
   beyond the editor header), builds once A0 is merged.
3. Thread "Run of show version history" writes the C1 plan right away, builds once A1 is
   merged (the snapshot needs the final row shape).

Before starting a PR, list threads to make sure no other thread owns it (lesson from the MVP).

## Per-PR checklist (every PR)

- Failing tests first: Vitest for libs, data and components; pgTAP for every table, policy
  and RPC (artist and anon see nothing they should not; sample guard attached); Deno tests for
  edge changes.
- `npm run verify:fast`; pgTAP with `supabase test db` (see `docs/runbooks/local-development-stack.md`).
- `docs/ui-conventions.md`: primitives first, no raw values, `<Metric>` for times and
  durations, `<Token>` only for machine tokens, TONES for status, copy through `t()`.
- Help center entry or "No help center impact."; page mini or "No mini." with a reason.
- Migrations generated with a timestamped name; never applied by hand.
- `npm run sync:mirrors` and `sync:mirrors:check` when a capability, entitlement or Trust fact changes.
- Public link impact reviewed and the PR template's run of show public link item filled in.
- A2 adds pgTAP and Deno tests for the `400 invalid_kind` rejection.
- PR body lists every decision made while building that Stefan has not seen.
