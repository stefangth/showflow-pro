# Run of show follow view and speaker timer (B2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everyone who reads a running order sees the live show as it happens (date tab, the
full view for readers and booked artists, the public share page), and a presenter or stage
monitor gets a full-screen speaker timer, in the app and through a new timer share link.

**Architecture:** B1's pure live math (`src/lib/runOfShow/live.ts` + `timing.ts`) is mirrored to
the edge so `run-of-show-view` can normalise an abandoned run and compute the planned end the same
way the app does. The view function gains the spec's six throttle buckets, a public live block
(position based, no ids), a timer snapshot for `kind = 'timer'` links, and an ETag that includes
the live row. In the app, staff follow over B1's realtime state; booked artists poll a new narrowed
read RPC (`run_of_show_follow_state`); the public page polls every 5 s while live and 30 s
otherwise. One pure `timerFace` drives both timer surfaces.

**Tech Stack:** Postgres (plpgsql, pgTAP), Deno edge functions (Deno test), React 18, TanStack
Query v5, react-router-dom v6, react-i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md`, sections "Live show"
(Behaviour: Follow view, throttle buckets), "Speaker timer", "Sharing", "Gating, help, docs", "B1
decisions". Roadmap row B2 in `docs/superpowers/plans/2026-12-16-run-of-show-phase-2-roadmap.md`.
Approved mockups: `.superpowers/sdd/2026-12-16-run-of-show-live/mockup/Follow.dc.html`,
`Timer.dc.html`, plus `Live.dc.html` (the live bar's Open timer) and `Edges.dc.html`. Style model:
`docs/superpowers/plans/2026-12-16-run-of-show-live.md` (B1, merged as PR 438).
Out of B2: actual vs planned and export with actual times (B3), prompter (skipped).

## Global Constraints

- Builds on `main` after PR 438 (B1), Lane A (A2: hashed tokens, `kind` column, `link_update`)
  and PR 439 (time zones). Read the merged code, not the older plans. PR 439 already moved
  `start_run_of_show_live` and the live bar clock from Berlin to the date's zone
  (`show_date_time_zone`, `zoneForDate` + `useWorkspaceZone`/`useViewerZone`); B1 decision 10
  (Europe/Berlin) is superseded on `main`. Every clock B2 adds reads the date's zone and shows
  "your time" (`live.venueTime` pattern) when the viewer's zone differs.
- Ships dark behind the `run_of_show` entitlement. Reading live state never needs the edit right.
- Migration: one, generated with `supabase migration new run_of_show_follow`; before generating
  run `ls supabase/migrations | tail -1` and make sure the new timestamp sorts after it (today the
  last is `20261217100000_time_zones.sql`). Never applied by hand.
- Public snapshot: no ids of any kind, no artist names, no caller, no run id, no step sequence,
  no `keep_times`, no actual times. The current row is named by `position` only.
- Artists and link holders never see actual times (the live log). Done rows show their planned
  length in every follow view (Decision 4).
- Throttle (spec, verbatim values): per IP before any lookup 1,500/min; unknown, revoked or
  expired token 30 per IP/min; valid token not live 120 per token hash + IP/min; valid token live
  1,200 per token hash + IP/min; per token across all IPs 3,000/min. The raw token never reaches a
  bucket key, table or log.
- Polling: 5 s while the sheet is live or paused, 30 s otherwise; honour `Retry-After`.
- UI rules (`docs/ui-conventions.md`): primitives first, no raw values, every time and duration a
  `<Metric>`, status from `TONES` (ahead or on time `confirmed`, behind `waiting`, over time
  `risk`), copy through `t()` in `runOfShow`, EN/DE key parity, Du-form, no em or en dashes, no
  exclamation marks, vocabulary variables (`{{show}}`, `{{artists}}`) for domain nouns.
- No UI beyond the approved artboards. States the mockups do not show are listed under
  "Needs Stefan's approval" below and are built only after he answers; until then the task ships
  the proposal behind the listed test and the PR body names it.
- Mockup copy that names a gender ships neutral.
- One PR. PR body lists every **(decision)** below and the public link impact.

## Decisions made in this plan (flag in the PR)

1. **(decision)** Share live math with the edge by mirroring, not by a second copy:
   `scripts/mirrors.manifest.json` gains `src/lib/runOfShow/timing.ts` →
   `supabase/functions/_shared/runOfShow/timing.ts` and `src/lib/runOfShow/live.ts` →
   `supabase/functions/_shared/runOfShow/live.ts` (mode `file`). `live.ts` imports
   `./timing.ts` (with the extension; `allowImportingTsExtensions` is on) so the copy resolves in
   Deno. The view uses `normaliseAbandoned` and `plannedEndMs` from the mirror.
2. **(decision)** The public live block names the current row by `position` (the snapshot carries
   no ids; `publicViewRows` already ids rows `p<position>`), never by row id.
3. **(decision)** Server side the view reports a run idle for good once it ended more than 12 hours
   ago, and reports an abandoned run (B1 decision 11) as ended at its last activity. The ETag
   includes this normalised state, so both flips reach open pages even though no row changed.
4. **(decision)** Follow views never show actual times: done rows are muted and show their planned
   length; the current row shows its countdown. (The Follow mockup's sample values for done rows
   happen to equal actual lengths; showing them would leak the live log to artists and anonymous
   link holders, which the task forbids.)
5. **(decision)** "Done" in a follow view is position based: callable rows before the current one.
   Artists and link holders cannot read the log, so `playedIds` is derived, not fetched.
6. **(decision)** While the sheet is live or paused the view answers `Cache-Control: private,
   no-cache` (the browser revalidates every 5 s poll with the ETag and gets a 304); otherwise the
   existing `private, max-age=15`. Without this the 15 s browser cache would swallow two of every
   three live polls.
7. **(decision)** The client offset to the server clock is computed only when the body's
   `serverNow` differs from the previous one. A browser revalidation (304) hands back the cached
   body with its old `serverNow`, which would otherwise skew every countdown.
8. **(decision)** Booked artists read the live state through a new narrowed SECURITY DEFINER read,
   `run_of_show_follow_state(p_sheet)` (sheet read predicate: admin or producer, or a booked artist
   with artist access on), polled 5 s / 30 s. It returns no caller id, caller name, run id, step
   sequence or `keep_times`. RLS on `run_of_show_live` stays admin and producer only, so artists get
   no realtime. Staff keep B1's realtime state (`useRunOfShowLive(sheetId, true)`).
9. **(decision)** Charging: a request is charged in bucket order and stops at the first refusal
   (a 429 from bucket 1 never charges bucket 3 or later). A malformed token, an unknown token and
   every "answered like revoked" case (revoked, expired, entitlement off, share links switched off,
   suspended org) are charged to bucket 3. "Live" for buckets 4 and 5 means
   `run_of_show_live_running` after `normaliseAbandoned`. Bucket keys:
   `ros-view:` + HMAC(ip) (bucket 1, unchanged so today's counters carry over),
   `ros-view-miss:` + HMAC(ip), `ros-view-link:` + HMAC(tokenHash|ip),
   `ros-view-live:` + HMAC(tokenHash|ip), `ros-view-token:` + HMAC(tokenHash), all with the existing
   `throttleBucket` subkey. Three sequential `claim_public_link_slot` calls per poll; no new RPC.
10. **(decision)** On 429 the view also sends `Access-Control-Expose-Headers: Retry-After` so the
    browser can read it; the value stays `THROTTLE_WINDOW_SECONDS` (60).
11. **(decision)** A link whose Time and Length are both hidden carries a live block without
    timing: `currentStartedAt`, `pausedAt`, `pausedSeconds`, `plannedStartAt` and `plannedEndAt` are
    null, and the page shows the Live pill and the highlight only (no countdown, no pace, no "Ends
    about"), since any of those would give the hidden durations away.
12. **(decision)** A timer link ignores the link column choice: it carries the show name, the
    date, the date's zone, every set session start, and the callable rows (`kind = 'item' and
    timed`) as `{ position, title, durationSeconds }`. Titles are empty when the sheet hides Title.
    No venue, no cells, no artists, no sections, notes or untimed rows. Choosing the Timer type is
    the owner's opt-in (spec), and the dialog lists this.
13. **(decision)** Timer links store `columns = ["title"]`; `link_create` with `kind: "timer"` and a
    `columns` field, and `link_update` with `columns` on a timer link, are `400 invalid_columns`.
    `kind` on `link_update` stays `400 invalid_kind`. Make new link keeps the kind.
14. **(decision)** The date tab shows the follow view as a window, as in the mockup: the last done
    callable row, the current row and the next two callable rows, all visible columns in the
    sheet's order (spec: follow views show all visible columns). No Follow switch there (the
    mockup has none); the full view and the share page carry it.
15. **(decision)** "Your next moment" (tab, artists only) is the viewer's next row at or after the
    current one, at its projected start: now plus the current row's remaining time plus the planned
    lengths in between (`projectedStartMs`).
16. **(decision)** The in-app timer page is open to anyone who can view the sheet
    (`useRunOfShowAccess().canView`), because the tab mockup offers Open timer to booked artists too.
    It renders without `AppLayout` (full screen, no chrome) and is opened with
    `window.open(path, 'run-of-show-timer-<sheetId>')`, with no `noopener` (it would make the
    browser ignore the name and stack windows; the page is same-origin). Hidden Title hides titles there
    too (one rule for both timers).
17. **(decision)** Timer last minute is `0 < remaining <= 60`; over time is `remaining < 0`, shown
    as `+m:ss` counting up. The coloured ring of the mockup is a new `ring` class on each `TONES`
    entry (a PR against `src/components/ui/tones.ts`), not a local colour.
18. **(decision)** The timer countdown needs a size beyond the 48 px scale top. Add one fontSize
    token `timer: "clamp(96px, 18vw, 240px)"` in `tailwind.config.ts` and document it in
    `docs/ui-conventions.md` §3 as the stage-display exception in the same PR. The surface reuses
    the live bar's `bg-accent-900 text-accent-50`.
19. **(decision)** Route order is pinned by one exported helper, `runOfShowRoutes()`, rendering the
    share route before the timer route before the editor route. `/run-of-show/share/timer` therefore
    renders the share page (which answers not found for a bad token), never the timer.
20. **(decision)** Help ids: B2 takes `P4.18` (producer) and `R3.8` (artist); B3 reserves `P4.19`.

## Where spec and merged code differ

- Spec: the share page "polls every 5 seconds while live"; merged view answers `max-age=15`, which
  would defeat that. Decision 6 keeps the spec intent.
- Spec: follow views have "auto-scroll with a Follow switch" on the date tab too; the approved tab
  artboard shows a short window and no switch. Mockup wins (Decision 14).
- Spec: the public snapshot "carries no ids"; the live block therefore uses `position` (Decision 2).
- B1 decision 10 (Europe/Berlin) is superseded on `main` by PR 439 (date zone everywhere).
- Merged `run-of-show-view` 404s any non-`sheet` link ("timer links until B2"); B2 removes that,
  and A2's `invalid_kind` for `timer` in `run-of-show-ops` (Tasks 4, 5).

## Needs Stefan's approval (not on any mockup)

Each item ships the proposal in brackets only after approval; the owning task names it.

- A. Follow "Reconnecting" state (spec names it; no artboard): [a `neutral` StatusPill "Reconnecting"
  in place of "Updated hh:mm:ss" in the follow footer and the timer's top line]. Task 8, Task 10.
- B. Timer idle with no countdown target (not the show day, no session time, or the planned start
  already passed): [show name, the first timed title, and "Not live yet" in the tag line, no
  countdown]. Task 10.
- C. Timer after End show: [tag "Ended", clock shows the ended time in the venue zone, no countdown].
  Task 10.
- D. A timer link in the share dialog's Active links list: [the row shows a `neutral` "Timer" badge
  after its name and has no Columns action]. Task 11.
- E. Follow footer on the desktop full view (the mockup shows it on the phone only): [same footer,
  sticky at the bottom of the page]. Task 9.

## Review Focus

1. **A run abandoned or ended long ago flips state with no row change.** The ETag must change
   anyway, or an open page keeps a "Live" pill forever. Deno test in Task 4 (same rows, `now`
   moved past 12 hours: different ETag, `live.state` changes).
2. **Browser cache versus 5 s polling.** A live answer with `max-age=15` is served from cache for
   15 s. Deno test in Task 4 pins `no-cache` while live and `max-age=15` otherwise.
3. **A 304 hands back an old `serverNow`.** Countdowns must not jump. Vitest in Task 6
   (`useServerOffset` keeps the first offset for a repeated `serverNow`).
4. **A link with Time and Length hidden while live.** No duration, start, planned end or countdown
   may leave the server. Snapshot guard test in Task 4, page test in Task 9.
5. **The current row is not in the snapshot** (deleted, `current_row_id` null, or past the 300 row
   cap). `currentPosition` is null; pages show the Live pill with no highlight and no countdown,
   and never crash. Tests in Tasks 1, 4 and 9.

---

### Task 1: Pure follow and timer math, mirrored live math

**Files:**
- Modify: `src/lib/runOfShow/live.ts` (import `./timing.ts`; new exports), `live.test.ts`
- Create: `src/lib/runOfShow/timer.ts`, `timer.test.ts`
- Modify: `scripts/mirrors.manifest.json` (two `file` entries, Decision 1)
- Create (generated): `supabase/functions/_shared/runOfShow/timing.ts`, `live.ts`

**Interfaces:**
- Consumes: B1 `live.ts` (`RunOfShowLiveState`, `LiveRow`, `isCallable`, `neighbourRowId`,
  `itemRemainingSeconds`, `plannedEndMs`, `projectedEndMs`, `running`, `rowLiveStatuses`,
  `normaliseAbandoned`), `timing.ts`.
- Produces (in `live.ts`):
  ```ts
  export const ENDED_VISIBLE_MS = 12 * 60 * 60 * 1000;
  export function isRunningState(s: Pick<RunOfShowLiveState, 'state'>): boolean; // live | paused
  /** Abandoned runs read as ended; an ended run older than ENDED_VISIBLE_MS reads as idle. */
  export function followState(s: RunOfShowLiveState, serverNowMs: number): RunOfShowLiveState;
  /** Callable rows before the current one (Decision 5). */
  export function derivedPlayedIds(rows: LiveRow[], currentId: string | null): Set<string>;
  export function followStatuses(rows: LiveRow[], s: RunOfShowLiveState): Map<string, RowLiveStatus>;
  /** now + max(remaining, 0) + planned seconds of callable rows strictly between current and rowId. */
  export function projectedStartMs(s: RunOfShowLiveState, rows: LiveRow[], rowId: string, nowMs: number): number | null;
  /** Tab window (Decision 14): last done callable row, current, next two callable rows, in order. */
  export function followWindow(rows: LiveRow[], currentId: string | null): string[];
  export function pollIntervalMs(s: Pick<RunOfShowLiveState, 'state'> | null): 5000 | 30000;
  ```
- Produces (`timer.ts`):
  ```ts
  export type TimerPhase = 'before' | 'running' | 'lastMinute' | 'over' | 'paused' | 'idle' | 'ended';
  export type TimerFace = {
    phase: TimerPhase;
    title: string | null;          // null when titles are hidden or there is no current row
    clockSeconds: number | null;   // remaining (running/lastMinute/paused), seconds past (over),
                                   // seconds to planned start (before), null otherwise
    progress: number | null;       // 0..1 elapsed share of the current row
    nextTitle: string | null;
    pace: Running | null;
    startsAtMs: number | null;     // before: planned start
    endedAtMs: number | null;      // ended
  };
  export function timerFace(input: {
    state: RunOfShowLiveState | null; rows: LiveRow[]; titleShown: boolean;
    plannedStartMs: number | null; plannedMinutes: number | null; nowMs: number;
  }): TimerFace;
  export function formatTimerClock(face: TimerFace): string | null; // "2:14", "+1:05", "12:40"
  ```

- [ ] **Step 1: Failing tests** (`live.test.ts`, `timer.test.ts`), fixed rows from the Follow
  mockup (Welcome 2:00, section ACT ONE, Opening number 8:30, The mirror scene 6:00, Aerial duet
  4:30, Act one main block 45:00, section INTERVAL, Interval 20:00, ..., Finale and bows 4:20):
  - `followState`: live with `lastActivityAt` 13 h old gives `ended` with `endedAt` = last activity
    (B1 normalisation); ended with `endedAt` 12 h + 1 s old gives `idle`; ended 11 h old stays ended.
  - `derivedPlayedIds` with current Aerial duet gives {Welcome, Opening number, The mirror scene};
    `followStatuses` marks those `done`, Aerial duet `current`, Act one main block `next`, sections
    `passive`; null current gives no `done`, no `current`.
  - `projectedStartMs`: at 20:03:16 with 2:14 left, Act one main block projects to exactly
    20:05:30 and Interval to 20:50:30 (20:05:30 + 45:00); Finale and bows equals now + 134 s + the
    sum of the planned lengths between (assert the exact sum from the fixture); a row before the
    current one gives null; paused freezes the remaining part.
  - `followWindow` with current Aerial duet gives [The mirror scene, Aerial duet, Act one main
    block, Interval] (sections skipped, as in the tab artboard); first row current gives [current,
    next, next+1]; null current gives the first three callable rows.
  - `pollIntervalMs`: live and paused 5000; idle, ended and null 30000.
  - `timerFace`: running 2:16 elapsed of 4:30 gives `{ phase:'running', clockSeconds:134,
    progress:≈0.504, nextTitle:'Act one main block' }` and `formatTimerClock` "2:14"; remaining 42
    gives `lastMinute` "0:42"; elapsed 5:35 gives `over` "+1:05"; paused keeps `clockSeconds` 134
    with `phase:'paused'`; idle on the show day 12:40 before a 19:30 planned start gives `before`,
    `title` = first callable title, "12:40"; `titleShown:false` gives `title:null` and
    `nextTitle:null` in every phase; ended gives `phase:'ended'` and `endedAtMs`; idle with
    `plannedStartMs` null or in the past gives `phase:'idle'`, `clockSeconds:null`.
  - mirror: `npm run sync:mirrors:check` passes and the two targets carry the GENERATED stamp.
- [ ] **Step 2: Run** `npx vitest run src/lib/runOfShow/live.test.ts src/lib/runOfShow/timer.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** No `Date.now()` inside; `nowMs` is passed. Change the import in
  `live.ts` to `./timing.ts`. Add the manifest entries (why: "Pure live show math; the public view
  normalises abandoned runs and computes the planned end exactly as the app does"), run
  `npm run sync:mirrors`.
- [ ] **Step 4: Run** the vitest command, `npm run sync:mirrors:check` and
  `deno check --node-modules-dir=none supabase/functions/_shared/runOfShow/live.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add pure follow and timer math, mirror live math to edge"`

### Task 2: Migration and pgTAP (`run_of_show_follow_state`)

**Files:**
- Create: `supabase/migrations/<timestamp>_run_of_show_follow.sql`
- Create: `supabase/tests/run_of_show_follow.test.sql`

**Interfaces:**
- Produces (SQL): `run_of_show_follow_state(p_sheet uuid) returns jsonb`, SECURITY DEFINER,
  `set search_path = public`, `stable`, granted to `authenticated` only (revoked from `public`,
  `anon`). Gate: `run_of_show_live_can_read(org)` **or** (`is_feature_enabled(org,'run_of_show')`
  and `run_of_show_artists_allowed(org)` and `is_booked_on_show_date(auth.uid(), sheet.show_date_id)`),
  else `42501 run_of_show_forbidden`. Answer:
  `{ "state": { sheet_id, state, current_row_id, current_started_at, paused_at, paused_seconds,
  show_started_at, planned_start_at, ended_at, session, last_activity_at, updated_at },
  "server_now": timestamptz }`, built from `run_of_show_live_json(p_sheet)` minus `caller_user_id`,
  `caller_name`, `run_id`, `step_seq`, `keep_times`, `org_id`.

- [ ] **Step 1: Failing pgTAP**, fixtures as in `supabase/tests/run_of_show_live.test.sql`:
  function exists; admin, producer without the edit right and a booked artist (artist access on)
  get the state; the answer has none of the keys `caller_user_id`, `caller_name`, `run_id`,
  `step_seq`, `keep_times`, `org_id`; an unbooked artist, a booked artist with artist access off,
  another org's admin and anon (no grant) are refused; entitlement off refuses everyone; a sheet
  that never went live returns `state = 'idle'` without inserting a `run_of_show_live` row;
  `run_of_show_live` RLS is unchanged (the booked artist still selects zero rows).
- [ ] **Step 2: Run** `supabase test db` (or the no-Docker PG16 recipe). Expected: FAIL.
- [ ] **Step 3: Write the migration** (header comment: why a narrowed definer read instead of an
  artist SELECT policy, Decision 8).
- [ ] **Step 4: Run** pgTAP again, all run of show files. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "let booked artists read the narrowed live state"`

### Task 3: View function throttle buckets

**Files:**
- Create: `supabase/functions/run-of-show-view/throttle.ts`, `throttle.test.ts`
- Modify: `supabase/functions/run-of-show-view/index.ts`, `index.test.ts`, `snapshot.ts`
  (bucket key helpers beside `throttleBucket`)

**Interfaces:**
- Produces:
  ```ts
  export const LIMITS = { ip: 1500, miss: 30, link: 120, live: 1200, token: 3000 } as const;
  export const THROTTLE_WINDOW_SECONDS = 60;
  export type BucketName = keyof typeof LIMITS;
  export function bucketKey(name: BucketName, p: { ip: string; tokenHash?: string }, serviceRoleKey: string): Promise<string>;
  /** Claims in order, stops at the first refusal; true when every claim passed or the throttle failed open. */
  export function claimAll(deps: Deps, claims: { name: BucketName; key: string }[]): Promise<boolean>;
  ```
  `index.ts` drops its `THROTTLE_LIMIT = 120`; `claimSlot` becomes a call to `claimAll`.

- [ ] **Step 1: Failing Deno tests.** A fake `admin.rpc('claim_public_link_slot')` keeps an
  in-memory fixed-window counter per bucket (honours `p_limit`), recording every call:
  - bucket 1 runs before any table read: the 1,501st request from one IP in a minute is 429
    with `Retry-After: 60` and the fake records no `run_of_show_share_links` read.
  - unknown token: charged to `miss` (keys start `ros-view-miss:`), the 31st from one IP is 429;
    a malformed token and a revoked, expired, entitlement-off, sharing-off and suspended-org link are
    charged to `miss` too.
  - **unknown token and valid not-live token never get the live limit:** 31 unknown-token polls
    from one IP give a 429 on the 31st; 121 polls of a valid idle link from one IP give a 429 on
    the 121st; no `ros-view-live:` key is ever claimed in either run.
  - valid live link: claims `ip`, `live`, `token` in that order; 1,201st poll from one IP is 429.
  - **80 followers on one IP polling a live sheet get no 429:** 80 clients × 12 polls (5 s for one
    minute) = 960 requests, all 200 or 304.
  - per token across IPs: 3,001 polls of one live link spread over 3 IPs (1,000 + 1,000 + 1,001)
    gives exactly one 429, on the last.
  - an abandoned run (last activity 13 h ago) is charged to `link`, not `live`.
  - no claimed key and no `console` line contains the raw token or its plain SHA-256 hex.
  - a 429 carries `Access-Control-Expose-Headers` including `Retry-After` (Decision 10).
  - claim RPC error: fails open (200), as today.
- [ ] **Step 2: Run** `deno test --allow-all supabase/functions/run-of-show-view/`. Expected: FAIL.
- [ ] **Step 3: Implement** the check order: bucket 1, token shape, hash, link lookup, the
  existing access checks (each refusal claims `miss` first, Decision 9), read the live row
  (`run_of_show_live`: `state, current_row_id, current_started_at, paused_at, paused_seconds,
  show_started_at, planned_start_at, ended_at, last_activity_at, updated_at` by `sheet_id` and
  `org_id`; a read error is a 500), then `live` or `link`, then `token`, then the sheet reads.
  Update the file header comment's check order.
- [ ] **Step 4: Run** the Deno tests. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "throttle the run of show view per link and while live"`

### Task 4: View function live block, timer snapshot, ETag, caching

**Files:**
- Modify: `supabase/functions/run-of-show-view/snapshot.ts`, `snapshot.test.ts`, `index.ts`,
  `index.test.ts`

**Interfaces:**
- Consumes: Task 1 mirror (`normaliseAbandoned`, `followState`, `plannedEndMs`, `isCallable`),
  Task 3 live row read.
- Produces (`SNAPSHOT_VERSION` = `"4"`):
  ```ts
  export interface PublicLive {
    state: 'idle' | 'live' | 'paused' | 'ended';
    currentPosition: number | null;
    currentStartedAt: string | null; pausedAt: string | null; pausedSeconds: number | null;
    showStartedAt: string | null; plannedStartAt: string | null; plannedEndAt: string | null;
    endedAt: string | null; serverNow: string;
  }
  // RunOfShowPublicSnapshot gains: kind: 'sheet'; timeZone: string; live: PublicLive
  export interface RunOfShowTimerSnapshot {
    kind: 'timer'; show: { program: string | null; subProgram: string | null };
    date: string; timeZone: string; sessions: { number: 1 | 2 | 3; start: string }[];
    plannedMinutes: number | null;
    rows: { position: number; title: string; durationSeconds: number }[];
    live: PublicLive; updatedAt: string; orgKind: OrgKind; allowGerman: boolean;
  }
  export function buildPublicLive(input: { live: LiveRowRead | null; rows: SnapshotInput['rows'];
    plannedMinutes: number | null; durationsShown: boolean; nowMs: number }): PublicLive;
  export function buildTimerSnapshot(input: SnapshotInput & { plannedMinutes: number | null;
    timeZone: string; live: PublicLive }): RunOfShowTimerSnapshot;
  // EtagParts gains: kind: 'sheet' | 'timer'; liveState: PublicLive['state'] | 'none';
  //                  liveUpdatedAt: string | null
  ```
  `index.ts`: selects `duration_minutes` on `show_dates`; reads the zone with
  `admin.rpc('show_date_time_zone', { p_show_date })` (service-role grant, PR 439); removes the
  `kind !== 'sheet'` 404; answers `{ ok: true, snapshot }` where `snapshot` is the sheet or timer
  shape.

- [ ] **Step 1: Failing Deno tests:**
  - payload guard (extend the existing key pin): sheet snapshot keys now include `kind`, `timeZone`,
    `live`; `live` keys exactly the `PublicLive` keys; timer snapshot keys exactly the
    `RunOfShowTimerSnapshot` keys; no value anywhere equals a row id, sheet id, user id, run id or
    the caller's name (seed them as distinctive strings).
  - `buildPublicLive`: current row at position 5 gives `currentPosition: 5`; a deleted current row
    or one outside the rows read gives null; `plannedEndAt` = `planned_start_at` + 135 min for
    `plannedMinutes` 135, + the timed total when null; `durationsShown: false` nulls every timing
    field (Decision 11, Review Focus 4); `live` null gives `state: 'idle'`.
  - timer: only `item` rows with `timed` true, in position order, `durationSeconds` 0 for a null
    length; sheet Title hidden gives every `title` ""; cells and the venue never appear; the link's
    columns are ignored.
  - ETag: changes when `run_of_show_live.updated_at` changes; changes when only `now` moves the run
    past 12 hours of inactivity (Review Focus 1); differs between a sheet and a timer link on the
    same sheet; unchanged across two idle polls.
  - headers: live or paused answers `Cache-Control: private, no-cache` on 200 and 304; idle and
    ended answer `private, max-age=15` (Review Focus 2).
  - a timer link that is revoked, expired or on a module-off org answers exactly like a sheet link.
- [ ] **Step 2: Run** `deno test --allow-all supabase/functions/run-of-show-view/`. Expected: FAIL.
- [ ] **Step 3: Implement.** Keep the snapshot an explicit allow-list (never spread a row). Update
  the file header comments (what the snapshot holds, the timer shape, caching).
- [ ] **Step 4: Run** the Deno tests and `deno check --node-modules-dir=none supabase/functions/run-of-show-view/index.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "return live state and timer snapshots from the run of show view"`

### Task 5: Timer link kind in `run-of-show-ops`

**Files:**
- Modify: `supabase/functions/_shared/shareLinks.ts` (`ENABLED_LINK_KINDS = ["sheet", "timer"]`),
  `supabase/functions/run-of-show-ops/index.ts`, `index.test.ts`
- Modify: the A2 pgTAP or Deno cases that asserted `timer` is `400 invalid_kind`

**Interfaces:**
- Produces: `link_create { kind: "timer" }` inserts `kind = 'timer'`, `columns = ["title"]`
  (Decision 13); answer shape unchanged.

- [ ] **Step 1: Failing Deno tests:** `link_create` with `kind: "timer"` returns 200 with
  `link.kind === "timer"` and `link.columns` `["title"]`; with `kind: "timer"` and `columns` is
  `400 invalid_columns`; `kind: "bogus"` is still `400 invalid_kind`; `link_update` with `columns` on
  a timer link is `400 invalid_columns`; `link_update` with `name` on a timer link works; `kind` on
  `link_update` is still `400 invalid_kind`; share links switched off still 403
  `share_links_disabled` for a timer link; the 10 active links per sheet limit counts timer links.
- [ ] **Step 2: Run** `deno test --allow-all supabase/functions/run-of-show-ops/`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update the header comment ("any kind is 400 invalid_kind" text).
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "allow timer share links"`

### Task 6: Data layer and hooks

**Files:**
- Modify: `src/data/runOfShow.ts` (+ test): public types, `fetchRunOfShowPublicSnapshot`,
  `createRunOfShowShareLink`
- Create: `src/data/runOfShowFollow.ts`, `runOfShowFollow.test.ts`
- Modify: `src/hooks/useRunOfShow.ts` (`useRunOfShowPublicSnapshot`) + test
- Create: `src/hooks/useRunOfShowFollow.ts`, `useRunOfShowFollow.test.tsx`
- Create: `src/hooks/useServerOffset.ts`, `useServerOffset.test.ts`

**Interfaces:**
- Consumes: Task 2 RPC, Task 4 shapes, B1 `useRunOfShowLive`, `useServerNow`.
- Produces:
  ```ts
  // data/runOfShow.ts
  export type RunOfShowPublicLive = { state: LiveStateName; currentPosition: number | null; ...as PublicLive };
  export type RunOfShowPublicSheet = RunOfShowPublicSnapshot & { kind: 'sheet'; timeZone: string; live: RunOfShowPublicLive };
  export type RunOfShowPublicTimer = { kind: 'timer'; ... as RunOfShowTimerSnapshot };
  export type RunOfShowPublicResult =
    | { ok: true; snapshot: RunOfShowPublicSheet | RunOfShowPublicTimer }
    | { ok: false; reason: RunOfShowPublicRefusal; retryAfterSeconds?: number };
  // a cached v3 body (no kind) reads as kind 'sheet' with live idle and timeZone from the
  // workspace default: normalisePublicSnapshot(raw): RunOfShowPublicSheet | RunOfShowPublicTimer
  export function createRunOfShowShareLink(client, args: { sheetId: string; kind?: RunOfShowShareLinkKind;
    expiresOn?: string | null; name?: string | null; columns?: string[] }): Promise<CreatedRunOfShowShareLink>;
  /** RunOfShowLiveState from the public block; currentRowId = `p<position>`. */
  export function publicLiveToState(live: RunOfShowPublicLive): RunOfShowLiveState;
  // data/runOfShowFollow.ts
  export function fetchRunOfShowFollowState(client, sheetId: string): Promise<{ state: RunOfShowLiveState; serverNow: string }>;
  // hooks
  export function useServerOffset(serverNow: string | null, requestMidpointMs: number | null): number;
  export function useRunOfShowPublicSnapshot(token): UseQueryResult<RunOfShowPublicResult> & { reconnecting: boolean };
  export function useRunOfShowFollow(a: { sheetId: string | null; staff: boolean; enabled: boolean }):
    { live: RunOfShowLiveState | null; offsetMs: number; isError: boolean; reconnecting: boolean };
  ```
  Query key for artists: `['run-of-show', 'follow', sheetId]`.

- [ ] **Step 1: Failing tests:**
  - `fetchRunOfShowPublicSnapshot`: a 429 whose `error.context.headers` carry `Retry-After: 60`
    returns `{ ok:false, reason:'rate_limited', retryAfterSeconds:60 }`; a v3 body without `kind`
    normalises to `kind:'sheet'`, `live.state:'idle'`; a timer body passes through.
  - `createRunOfShowShareLink` sends `kind: 'timer'` and no `columns` for a timer link, `kind:
    'sheet'` by default.
  - `fetchRunOfShowFollowState` calls `run_of_show_follow_state` with `p_sheet` and maps to
    `RunOfShowLiveState` with `callerUserId`, `callerName`, `runId` null and `stepSeq` 0.
  - `useServerOffset`: `serverNow` 20:03:16.000 with midpoint 20:01:46.000 gives 90000; the same
    `serverNow` again with a later midpoint keeps 90000 (Review Focus 3); a new `serverNow` updates it.
  - `useRunOfShowPublicSnapshot`: refetch interval 5000 while `snapshot.live.state` is live or
    paused, 30000 otherwise; a rate-limited answer keeps the previous snapshot, sets `reconnecting`,
    and waits `retryAfterSeconds` before the next poll; a network error after a good answer keeps
    the data and sets `reconnecting`; the next good answer clears it.
  - `useRunOfShowFollow`: `staff: true` uses B1's `useRunOfShowLive` (realtime, no polling of the
    follow RPC); `staff: false` polls the follow RPC every 5000 while live, 30000 otherwise; `live`
    is passed through `followState` (abandoned reads as ended); nothing fetches when `enabled` is false.
- [ ] **Step 2: Run** `npx vitest run src/data/runOfShow.test.ts src/data/runOfShowFollow.test.ts src/hooks/useRunOfShow src/hooks/useRunOfShowFollow.test.tsx src/hooks/useServerOffset.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** The follow RPC is not in the generated types: a local pending-RPC
  cast like `callPendingLiveRpc` (comment: delete at the next types regen).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add follow data access and polling hooks"`

### Task 7: UI primitives for the timer

**Files:**
- Modify: `tailwind.config.ts` (fontSize `timer`), `src/components/ui/tones.ts` (`ring` per tone),
  `src/components/ui/metric.tsx` (`size="timer"`), `src/components/ui/metric.test.tsx`,
  `docs/ui-conventions.md` §3 and §5, `scripts/tailwindThemeCollisions.test.ts` only if it lists keys

**Interfaces:**
- Produces: `Metric` `size?: 'inline' | 'body' | 'lg' | 'timer'`; `TONES[tone].ring` (e.g.
  `ring-[var(--amber-500)]` for `waiting`, `ring-[var(--red-500)]` for `risk`, `ring-accent-500`
  for `accent`, `ring-muted-foreground` for `neutral`, green for `confirmed`).

- [ ] **Step 1: Failing tests:** `Metric size="timer"` renders `text-timer` with `tabular-nums`;
  every `TONES` entry has a `ring` string starting with `ring-`; the theme collision test passes
  with `timer` as a fontSize key.
- [ ] **Step 2: Run** `npx vitest run src/components/ui scripts/tailwindThemeCollisions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** (Decisions 17, 18). Add to `docs/ui-conventions.md` §3: "One exception
  above 48: `text-timer` (clamp 96 to 240) for the speaker timer's countdown on a stage display,
  through `<Metric size="timer">` only."
- [ ] **Step 4: Run** it plus `npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the timer metric size and tone rings"`

### Task 8: Follow components

**Files:**
- Create in `src/components/runOfShow/follow/`: `FollowHeader.tsx`, `FollowFooter.tsx`,
  `JumpToNow.tsx`, `FollowStatePill.tsx`, `useFollowScroll.ts`, and a test per file
- Modify: `src/components/runOfShow/RunOfShowReadTable.tsx` (+ test): optional `follow` prop on
  `RunOfShowReadTable` and `RunOfShowReadList`
- Modify: `src/i18n/locales/{en,de}/runOfShow.json` (`follow.*`)

**Interfaces:**
- Consumes: Task 1 (`followStatuses`, `elapsedSeconds`, `itemRemainingSeconds`, `projectedEndMs`,
  `plannedEndMs`, `running`), `useServerNow`, `venueClock`, `RUNNING_TONE` from B1's
  `useLiveClock.ts`.
- Produces:
  ```ts
  export type FollowRowProps = { statuses: Map<string, RowLiveStatus>; progress: number;
    currentRemaining: number | null };
  // RunOfShowReadTable/List gain: follow?: FollowRowProps; rowRef?: (id: string) => (el: HTMLElement | null) => void
  export function FollowHeader(p: { live: RunOfShowLiveState; rows: LiveRow[]; plannedEndMs: number | null;
    nowMs: number; venueZone: string; viewerZone: string; actions?: React.ReactNode }): JSX.Element;
  export function FollowStatePill(p: { live: RunOfShowLiveState; currentTitle: string | null;
    venueZone: string }): JSX.Element | null; // paused and ended states
  export function FollowFooter(p: { follow: boolean; onFollowChange: (v: boolean) => void;
    updatedAt: Date | null; reconnecting: boolean }): JSX.Element;
  export function JumpToNow(p: { onClick: () => void }): JSX.Element;
  export function useFollowScroll(currentId: string | null, active: boolean):
    { follow: boolean; setFollow: (v: boolean) => void; jumpToNow: () => void;
      rowRef: (id: string) => (el: HTMLElement | null) => void };
  ```

- [ ] **Step 1: Failing tests** (fake timers, server time 20:03:16, venue zone Europe/Berlin):
  - `FollowHeader` live: "Live" pill (`accent` tone), "2:14 left", pace "1:20 behind" in the
    `waiting` tone, "Ends about 21:46" with the time in a `Metric`; a viewer zone that differs adds
    the "your time" line from `live.venueTime`; with `currentRemaining` null (Decision 11 or Review
    Focus 5) no "left", no pace, no "Ends about".
  - `FollowStatePill`: paused shows "Paused at Aerial duet" in `waiting`; ended shows "Ended 21:47 ·
    2:17:12" (ended clock in the venue zone, length `endedAt - showStartedAt`) in `neutral`; idle
    renders nothing.
  - read table with `follow`: done rows carry `data-live="done"` and are muted with their planned
    length; the current row carries `data-live="current"`, a fill layer whose inline width is
    `progress` as a percentage, and its countdown in the length cell; sections and notes unchanged;
    no `follow` renders exactly as before (existing snapshot tests unchanged).
  - `useFollowScroll`: a new current row calls `scrollIntoView({ block: 'center' })` on its element
    while `follow` is on; a user `wheel`, `touchmove` or `keydown` scroll on the scroll container
    turns `follow` off; programmatic scrolls do not; `jumpToNow` scrolls and turns it on;
    inactive (not live) never scrolls.
  - `FollowFooter`: a `Switch` labelled "Follow" bound to `follow`; "Updated 20:03:14" in the
    viewer's zone; with `reconnecting` the proposal for approval item A.
  - `JumpToNow`: a button "Jump to now" with the arrow icon at 14 px.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/follow src/components/runOfShow/RunOfShowReadTable.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `StatusPill`, `Metric`, `Switch`, `Button` (`secondary`),
  `WithMetric`. `aria-live="polite"` only on the current title, never on the ticking countdown.
  Copy EN under `follow.*`: `live` "Live", `left` "{{duration}} left", `endsAbout` "Ends about
  {{time}}", `follow` "Follow", `updated` "Updated {{time}}", `jumpToNow` "Jump to now",
  `pausedAt` "Paused at {{title}}", `ended` "Ended {{time}} · {{duration}}", `openTimer` "Open
  timer", `openFullView` "Open full view", `nextMoment` "Your next moment: {{title}} at about
  {{time}}", `reconnecting` "Reconnecting" (item A). DE: "Live", "noch {{duration}}", "Endet gegen
  {{time}}", "Folgen", "Aktualisiert {{time}}", "Zu jetzt springen", "Pausiert bei {{title}}",
  "Beendet {{time}} · {{duration}}", "Timer öffnen", "Ganze Ansicht öffnen", "Dein nächster
  Moment: {{title}} gegen {{time}}", "Verbindung wird wiederhergestellt".
- [ ] **Step 4: Run** it plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add follow view components"`

### Task 9: Wire the follow view (date tab, full view, share page)

**Files:**
- Modify: `src/components/runOfShow/RunOfShowTab.tsx` (+ `RunOfShowTab.test.tsx`)
- Modify: `src/pages/RunOfShowPage.tsx` (+ new `src/pages/RunOfShowPage.follow.test.tsx`)
- Modify: `src/pages/RunOfShowSharePage.tsx` (+ `RunOfShowSharePage.test.tsx`)
- Modify: `src/lib/runOfShow/publicView.ts` (`PUBLIC_POLL_SECONDS` becomes the not-live value;
  add `PUBLIC_LIVE_POLL_SECONDS = 5`; `PUBLIC_REVOKE_LAG_SECONDS` unchanged)

**Interfaces:**
- Consumes: Tasks 6 and 8; `useRunOfShowAccess`, `myMoments`, `resolveColumns`, `zoneForDate`.

- [ ] **Step 1: Failing tests:**
  - tab, live, booked artist (`myArtistId` set): a band with the Live pill, the current title,
    "2:14 left", the pace pill and two secondary buttons "Open timer" and "Open full view"; below it
    the four-row window (Decision 14) in all visible columns in the sheet's order; a footer "Your
    next moment: Finale and bows at about HH:MM" with the clock from `projectedStartMs` in the venue zone; no Follow switch. Not live: exactly today's tab.
    Paused and ended show `FollowStatePill`. The bottom row's open button is hidden while the band
    shows (no duplicate). Staff use realtime (`staff: true`), artists the follow RPC.
  - full view (`canEdit` false: producer without the right, booked artist): live shows
    `FollowHeader`, the read table with `follow`, the sticky `FollowFooter` (item E) and
    `JumpToNow` once the viewer scrolls away; editors keep B1's live bar and never get the follow
    view; `canEdit` editors' page is unchanged.
  - share page, sheet kind, phone width, live: header with Live, pace and "Ends about" in the
    snapshot's zone; the list with the current row filled and its countdown; footer with the Follow
    switch and "Updated"; polling every 5 s (assert the hook's interval); with a link whose Time and
    Length are hidden: Live pill and highlight only (Review Focus 4); `currentPosition` null: Live
    pill, no highlight, no countdown (Review Focus 5); rate limited after a good answer: the last
    state stays and keeps counting down, footer shows item A.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/RunOfShowTab.test.tsx src/pages/RunOfShowPage.follow.test.tsx src/pages/RunOfShowSharePage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Live rows from `publicViewRows` on the share page (ids `p<position>`,
  `publicLiveToState`); planned end from `live.plannedEndAt`; offset from `useServerOffset`.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "show the live show in every read view"`

### Task 10: Speaker timer (component, in-app page, routes, live bar, share page)

**Files:**
- Create: `src/components/runOfShow/timer/SpeakerTimer.tsx`, `SpeakerTimer.test.tsx`
- Create: `src/pages/RunOfShowTimerPage.tsx`, `RunOfShowTimerPage.test.tsx`
- Create: `src/features/runOfShow/runOfShowRoutes.tsx`, `src/App.runOfShowRoutes.test.tsx`
- Modify: `src/config/app.config.ts` (`ROUTES.RUN_OF_SHOW_TIMER: '/run-of-show/:showDateId/timer'`,
  `runOfShowTimerPath(showDateId)`, `ROUTE_FEATURES` entry `run_of_show`), `src/App.tsx`
- Modify: `src/components/runOfShow/live/LiveBar.tsx` + test (Open timer), `RunOfShowPage.tsx`
- Modify: `src/pages/RunOfShowSharePage.tsx` (timer kind) + test
- Modify: locales (`timer.*`)

**Interfaces:**
- Consumes: Task 1 `timerFace`, `formatTimerClock`; Task 6 hooks; Task 7 primitives.
- Produces:
  ```ts
  export function SpeakerTimer(p: { showTitle: string; face: TimerFace; nowMs: number;
    venueZone: string; viewerZone: string; reconnecting?: boolean }): JSX.Element;
  export function runOfShowTimerPath(showDateId: string): string;
  export function runOfShowRoutes(el: { editor: ReactNode; timer: ReactNode; share: ReactNode }): ReactElement[];
  // LiveBar gains: onOpenTimer?: () => void (rendered only when given)
  ```

- [ ] **Step 1: Failing tests:**
  - `SpeakerTimer`: running shows the show title, the venue clock "20:03:16", title "Aerial duet",
    countdown "2:14" in `Metric size="timer"`, a `Progress` at about 50, "Next: Act one main block"
    and the pace "1:20 behind" in `waiting`; last minute: tag "Wrap up", countdown and ring in
    `TONES.waiting`; over time: tag "Over time", "+1:05", `TONES.risk`; paused: tag "Paused",
    countdown muted, foot "Waiting for the caller"; before: tag "Starts at 19:30", title "Walk in
    music", "12:40", foot "Counting down to the planned start"; idle and ended per approval items B
    and C; `title` null renders no title and no "Next"; `reconnecting` per item A. The root has
    `role="timer"` and `aria-label` "Speaker timer"; the countdown is not `aria-live`.
  - routes (`App.runOfShowRoutes.test.tsx`, rendering `runOfShowRoutes` with stubs in a
    `MemoryRouter`): `/run-of-show/share/<64 hex>` renders share; `/run-of-show/<uuid>/timer`
    renders timer; `/run-of-show/<uuid>` renders editor; `/run-of-show/share/timer` renders share
    (Decision 19); `/run-of-show/<uuid>/timer/extra` renders none of them.
  - `RunOfShowTimerPage`: a viewer without `canView` sees the not-found screen; staff use realtime
    state, an artist the follow RPC; no `AppLayout` chrome; titles empty when the sheet hides Title.
  - `LiveBar`: "Open timer" is a secondary button that calls `onOpenTimer` (replaces B1's "does
    not offer Open timer" test); `RunOfShowPage` passes a handler that calls
    `window.open(runOfShowTimerPath(id), 'run-of-show-timer-<sheetId>')`; `CallerPhone`
    stays without it.
  - share page with a timer snapshot renders `SpeakerTimer` full screen (no `TopBar`, no table),
    polls 5 s while live, keeps `noindex` and `no-referrer`; refusals render the existing empty states.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/timer src/pages/RunOfShowTimerPage.test.tsx src/App.runOfShowRoutes.test.tsx src/components/runOfShow/live/LiveBar.test.tsx src/pages/RunOfShowSharePage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Surface `bg-accent-900 text-accent-50 min-h-dvh`; tags are
  `StatusPill`; the ring is `ring-4 ring-inset` plus `TONES[tone].ring`. Copy EN under `timer.*`:
  `label` "Speaker timer", `wrapUp` "Wrap up", `overTime` "Over time", `paused` "Paused",
  `waiting` "Waiting for the caller", `startsAt` "Starts at {{time}}", `countingDown` "Counting
  down to the planned start", `next` "Next: {{title}}", plus items B and C. DE: "Sprecher-Timer",
  "Zum Ende kommen", "Überzogen", "Pausiert", "Warten auf die Ansage", "Beginnt um {{time}}",
  "Countdown bis zum geplanten Beginn", "Als Nächstes: {{title}}". Check DE wording against
  `copyLint` (the hyphen in "Sprecher-Timer" is not a dash the lint bans; if it is, use
  "Sprechertimer").
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "add the speaker timer page and timer links on the share page"`

### Task 11: Share dialog link type

**Files:**
- Modify: `src/components/runOfShow/ShareRunOfShowDialog.tsx` (+ test), `src/hooks/useRunOfShow.ts`
  (create mutation passes `kind`), locales (`share.*`)

**Interfaces:**
- Consumes: Task 6 `createRunOfShowShareLink({ kind })`.

- [ ] **Step 1: Failing tests:** the new link form shows a radiogroup "What the link shows" with
  "Sheet" ("Rows and visible columns", checked by default) and "Timer" ("Countdown and next title
  only"); picking Timer hides the name-independent column choice, shows "For a presenter or stage
  monitor. It shows the current and next title and the countdown. No cells, no {{artists}}." and
  turns the button into "Create timer link"; creating sends `kind: 'timer'` and no `columns`; the
  copy-once step is the same; a timer link in Active links follows approval item D and has no
  Columns action; Make new link on a timer link creates a timer link.
- [ ] **Step 2: Run** `npx vitest run src/components/runOfShow/ShareRunOfShowDialog.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `RadioGroup` (cards styled as the artboard via `className`,
  `rounded-card`, checked state `border-accent-500 bg-accent-tint`). DE: "Was der Link zeigt",
  "Ablauf", "Zeilen und sichtbare Spalten", "Timer", "Nur Countdown und nächster Titel", "Für
  Moderation oder einen Bühnenmonitor. Er zeigt den aktuellen und den nächsten Titel und den
  Countdown. Keine Zellen, keine {{artists}}.", "Timer-Link erstellen".
- [ ] **Step 4: Run** it plus `npx vitest run src/i18n`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "offer timer links in the share dialog"`

### Task 12: Help, Trust, privacy, system map, changelog, spec

**Files:**
- Modify: `src/lib/help/items.ts` (EN + DE), `src/lib/trust/facts.ts`, `public/trust.json`
  (regenerated), `docs/legal/privacy-policy.en.md`, `docs/legal/privacy-policy.de.md`,
  `docs/system-map.md`, `src/data/systemMap.ts`, `public/changelog.md`, `public/changelog.json`
  (regenerated), `docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md` (a "B2
  decisions" section listing Decisions 1 to 20 as built)

- [ ] **Step 1: Help.** `P4.18` (producer, surface "Run of show · Follow and timer", updated
  `2026-12-17`): who sees the live row where (date tab, full view, share links), Open timer, timer
  links and exactly what they show, polling every few seconds. `R3.8` (artist, surface "Run of show
  · Live", updated `2026-12-17`): following the show on the date and the full view, Jump to now,
  Open timer, that actual times are never shown. EN and DE, Du-form, `{{show}}`/`{{artist}}`
  variables. Page mini: "No mini change" (the editor page's steps are unchanged; the timer page is a
  full-screen stage display with no chrome, "No mini." for it).
- [ ] **Step 2: Trust and privacy.** Visibility notes: share links "Holders read the link's chosen
  columns and, while the show is live, which row is on and its countdown; timer links show only
  timed titles and the countdown"; artists on sheets add "and which row is on while it is live".
  Privacy 3.8 gains one sentence for each (live position on links and for booked artists; timer
  links). No new retention row (no new stored data); section 2's IP-hash sentence stays true (bucket
  keys are keyed hashes). Run `npm run sync:mirrors` to rebuild `public/trust.json`.
- [ ] **Step 3: System map** (both files in the same commit): rows for `/run-of-show/share/:token`
  and `run-of-show-view` (the six buckets with their limits, 5 s while live, `no-cache` while live,
  the timer snapshot, live block by position), `run-of-show-ops` (timer kind allowed, its columns
  rules), and a new rpc row `run_of_show_follow_state` (narrowed read for booked artists).
- [ ] **Step 4: Changelog.** Fold into the existing `## 2.0.0` block under `### New`, after "Show
  while calling" (no version bump):
  - `- **Follow the show live** — Everyone reading the running order sees the row that is on now, its countdown and whether the show runs ahead or behind: on the date, in the full view and on share links, which refresh every few seconds while the show is live. Booked artists see when their next moment is coming.`
  - `- **Speaker timer** — Open timer in the live bar shows a full screen countdown for a presenter or a stage monitor, with the next title and a warning in the last minute. A timer link shares just that, without cells or artist names.`
  Check the block's other bullets use the same dash style (they do: `**Title** — description`, the
  changelog format CLAUDE.md prescribes). Run
  `deno run --allow-read --allow-write scripts/changelog-to-json.ts`.
- [ ] **Step 5: Run** `npx vitest run src/lib/help src/lib/trust src/i18n src/data/systemMap` and
  `npm run sync:mirrors:check`. Expected: PASS.
- [ ] **Step 6: Commit** `git commit -m "document follow view and speaker timer"`

### Task 13: Verify and open the PR

- [ ] **Step 1:** `npm run verify:fast`. Expected: green.
- [ ] **Step 2:** pgTAP: every run of show file plus `sample_readonly_guard.test.sql`.
- [ ] **Step 3:** Manual check with the local stack if available: editor goes live, a second
  browser on the share link on a phone width, a timer link on a third, the timer window from the
  live bar, an artist on the date tab. Otherwise say in the PR it was not run.
- [ ] **Step 4:** PR "Run of show: follow view and speaker timer (B2)": Decisions 1 to 20, approval
  items A to E with Stefan's answers, public link impact ("links now show the live row and a
  countdown; timer links are new and opt-in; no new stored data"), system map updated, "No mini
  change", the migration name.
