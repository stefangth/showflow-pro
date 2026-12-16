# Run of show A2: link name, per-link columns, hashed tokens

Roadmap item A2 of `2026-12-16-run-of-show-phase-2-roadmap.md`. Spec section "Sharing" of
`docs/superpowers/specs/2026-12-16-run-of-show-phase-2-design.md` (Stefan approved hashing on
2026-12-16). Approved mockup: cards 6 and 7 of https://claude.ai/artifact/WdzQDtmeiHr3ABra9CgyhY.
Builds on A1 (branch `a1-local`: `src/lib/runOfShow/columns.ts`, snapshot v3). Ships dark
behind `run_of_show`. Test first in every task. B2 (timer links, live throttle buckets) and C5
(files on links) read the shapes below as they are: do not rename a key without updating the spec.
A2 builds no live throttle bucket: the single per-IP bucket (120 per 60 s) stays as it is.

## Contracts shared by the tasks

### Database (`run_of_show_share_links`)

New columns (migration 1):
- `name text null`, check `run_of_show_share_links_name_shape`: null, or `btrim(name) = name` and
  1 to 60 characters. Ops trims and sends null for blank.
- `columns jsonb not null default '["title"]'`, check `run_of_show_share_links_columns_shape` via
  immutable `run_of_show_link_columns_valid(jsonb)`: an array of distinct strings, 1 to 64
  characters each, at most 16 entries, contains `"title"`, never contains `"artists"`. Keys of
  columns that no longer exist may stay (they are ignored on read). The default only serves
  fixtures and direct inserts; ops always writes the list.
- `kind text not null default 'sheet'`, check `run_of_show_share_links_kind` `kind in ('sheet','timer')`.
- `share_files boolean not null default false` (read by nothing until C5).
- Immutable helper `run_of_show_visible_link_keys(p_columns jsonb, p_builtin jsonb) returns jsonb`:
  `"title"` always, `"time"` and `"duration"` when not `visible: false` in `p_builtin`, then every
  department key with `visible = true`; never `"artists"`. Backfill:
  `update ... set columns = run_of_show_visible_link_keys(s.columns, s.builtin_columns) from run_of_show_sheets s where s.id = l.sheet_id`.
  Revoked and expired links are backfilled too (one rule, no special case).

Hashing (migration 2):
- `token_hash text not null`, check `run_of_show_share_links_token_hash_shape` `~ '^[0-9a-f]{64}$'`,
  unique index `run_of_show_share_links_token_hash_key`. Default
  `encode(sha256(convert_to(<two gen_random_uuid hex>, 'UTF8')), 'hex')`: a direct insert gets a
  hash whose raw token nobody ever saw (an unusable link), so fixtures keep working.
- `token` is dropped (its unique constraint and default go with it). No plaintext column remains.
- Immutable `run_of_show_share_token_hash(p_token text) returns text` =
  `encode(sha256(convert_to(p_token, 'UTF8')), 'hex')` (PostgreSQL's built-in `sha256`, no
  pgcrypto). Revoked from public, anon, authenticated; service_role only. Test vector, shared by
  pgTAP and Deno: token `0123456789abcdef` repeated 4 times hashes to
  `a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e`.
- Column privileges: `revoke select on run_of_show_share_links from authenticated`, then
  `grant select (id, org_id, sheet_id, name, columns, kind, share_files, expires_at, revoked_at,
  created_by, created_at)` to authenticated. Editors (RLS unchanged) can list links but never
  read `token_hash`. service_role keeps everything; anon stays revoked.

### Migrations and their order

Both generated with `supabase migration new` after A1's `20261216200000`, never applied by hand.
1. `<ts>_run_of_show_share_link_columns.sql`: validator, helper, four columns, constraints,
   backfill. Rollback (in the header comment): drop the four columns, constraints and two functions.
2. `<ts+1>_run_of_show_share_token_hash.sql`: hash function, `token_hash` column, one
   `update ... set token_hash = run_of_show_share_token_hash(token)` (no `raise`, no `returning`,
   nothing logged), not null, check, unique index, default, drop `token`, column grants.
   Irreversible by design (the header says so): rolling it back means revoking every link
   made before it. Migration 1 can be rolled back alone without touching it, and the reverse.
Both updates run with `set_config('showflow.sample_write', 'on', true)` so
`zz_sample_readonly_guard` lets the backfill through on sample orgs, and switch it back off.
Neither touches `revoke_run_of_show_links_on_disable`, `revoke_run_of_show_share_links` or
`demo_sandbox_links`.

### Shared Deno module `supabase/functions/_shared/shareLinks.ts` (owner: task 2)

```ts
export const LINK_KINDS = ["sheet", "timer"] as const;          // the table check
export const ENABLED_LINK_KINDS: readonly string[] = ["sheet"]; // B2 adds "timer"
export const LINK_NAME_MAX = 60;
export const LINK_COLUMNS_MAX = 16;
/** 32 bytes from crypto.getRandomValues as 64 lowercase hex: the same shape as MVP tokens. */
export function newShareToken(): string;
/** SHA-256 of the UTF-8 token, lowercase hex. The only way any code turns a token into a key. */
export async function hashShareToken(token: string): Promise<string>;
/** Twin of run_of_show_visible_link_keys (pinned by the same fixtures as pgTAP). */
export function visibleLinkKeys(sheetColumns: unknown, builtin: unknown): string[];
/** Dedupe, drop keys not on the sheet, add "title". Returns null when the input is not an
 *  array of strings, holds "artists", or exceeds LINK_COLUMNS_MAX. */
export function normalizeLinkColumns(raw: unknown, sheetColumns: unknown): string[] | null;
```

### `run-of-show-ops` actions and errors

- `link_create { sheet_id, expires_on?, name?, columns?, kind?, share_files? }`. Generates the token
  with `newShareToken`, inserts `token_hash` only, answers
  `{ ok, link: { id, token, name, columns, kind, expires_at } }`. This is the one and only time
  the raw token leaves the server. `columns` omitted: `visibleLinkKeys` of the sheet (so an
  older client keeps working).
- `link_update { link_id, name?, columns?, share_files?, kind? }`: at least one of name, columns,
  share_files. Same gate as create (role, capability, entitlement, sample refusal, 403
  `share_links_disabled`), org read from the link row. Only a live link (not revoked, not
  expired): else 409 `link_inactive`. Answers `{ ok, link: { id, name, columns, kind, expires_at } }`.
  Expiry never changes through update; any kind is 400 invalid_kind (fixed at creation).
- `link_revoke` unchanged.
- Errors, checked while parsing the body (before auth, no table read): 400 `bad_request` (shape,
  or `share_files: true` until C5), 400 `invalid_kind` (any `kind` present that is not in
  `ENABLED_LINK_KINDS`, `"timer"` included), 400 `invalid_name` (over 60 after trim),
  400 `invalid_columns` (not an array of strings, `"artists"`, more than 16). After the gate:
  existing 401/403/404, 409 `too_many_links`, 400 `invalid_expiry`, 409 `link_inactive`, 500.
- No log line ever carries a token or a hash.

### `run-of-show-view` lookup and filtering

- Order: throttle (unchanged), token shape (`^[0-9a-f]{64}$`, unchanged), `hashShareToken` once,
  `.eq("token_hash", hash)` selecting `org_id, sheet_id, expires_at, revoked_at, kind, columns`.
  `kind !== "sheet"` answers 404 `not_found` until B2. The rest of the check order is unchanged.
- Rule: a column is in `snapshot.columns` only if it is visible on the sheet (A1's
  `publicColumns`) **and** (`key === "title"` or in the link's `columns`). Artists never. Cells
  carry only those keys. Title hidden on the sheet still blanks item titles. Durations are
  always sent (timing needs them), as in A1. The 12 cell cap applies after the filter.
- `buildPublicSnapshot` input gains `linkColumns: string[]`. Snapshot shape unchanged, so
  `SNAPSHOT_VERSION` stays "3"; `EtagParts` gains `linkColumns` (sorted, joined) so a column
  change reaches open pages within `PUBLIC_REVOKE_LAG_SECONDS` (45). The link name is never sent.

### TypeScript (`src/data/runOfShow.ts`, `src/lib/runOfShow/linkColumns.ts`)

```ts
export type RunOfShowShareLinkKind = "sheet" | "timer";
export interface RunOfShowShareLink {            // `token` removed
  id: string; name: string | null; columns: string[]; kind: RunOfShowShareLinkKind;
  expiresAt: string; createdAt: string;
}
export interface CreatedRunOfShowShareLink extends RunOfShowShareLink { token: string }
createRunOfShowShareLink(client, { sheetId, expiresOn?, name?, columns }): Promise<CreatedRunOfShowShareLink>;
updateRunOfShowShareLink(client, { linkId, name?, columns? }): Promise<RunOfShowShareLink>;
// fetchRunOfShowShareLinks selects "id, name, columns, kind, expires_at, created_at" (cast once).
export const useUpdateRunOfShowShareLink = () => useRunOfShowMutation(...);

// linkColumns.ts, pure, used by both dialogs and the list rows
export type LinkColumnState = "on" | "off" | "locked_on" | "locked_off" | "hidden_on_sheet";
export interface LinkColumnRow { key: string; label: string; state: LinkColumnState; chosen: boolean }
export function linkColumnRows(all: DisplayColumn[], chosen: string[]): LinkColumnRow[]; // sheet order
export function defaultLinkChoice(all: DisplayColumn[]): string[];  // visible, no artists, title
export function linkColumnCount(all: DisplayColumn[], chosen: string[]): { shown: number; total: number };
export function toggleLinkColumn(chosen: string[], key: string, on: boolean): string[]; // keeps hidden keys
```
`all` is A1's `allColumns(sheet, labels, true)`. `total` = columns visible on the sheet except
Artists; `shown` = those the link shows (Title counted when visible). A hidden-on-sheet key the
link chose stays in `chosen` on save, so it comes back when the sheet shows it again.
`errors.ts` maps `invalid_kind`, `invalid_columns`, `invalid_name`, `link_inactive` to
`errors.shareInvalidKind`, `errors.shareInvalidColumns`, `errors.shareInvalidName`,
`errors.shareLinkInactive` (task 5 writes the EN and DE strings).

## Task 1: migrations and pgTAP (owner: the two migrations, `supabase/tests/run_of_show_share_link_columns.test.sql`)

pgTAP first, named cases:
- `defaults: name null, columns ["title"], kind sheet, share_files false`.
- `invalid_kind at the table: kind 'bogus' refused 23514, 'timer' accepted by the check` (the
  edge refuses timer, see task 2).
- `columns shape: missing title, artists, not an array, duplicate, empty key, 17 entries refused`.
- `name shape: blank, untrimmed, 61 characters refused; 'Lighting desk' accepted`.
- `visible link keys: default sheet gives time, duration, title; hidden Length and hidden
  department column left out; Title hidden still gives title; artists never` (fixtures copied
  verbatim into task 2's Deno test).
- `every existing link has title and no artists after the backfill` (count of offenders = 0).
- `no plaintext token: hasnt_column token; the only column whose name contains token is token_hash`
  (information_schema query).
- `token_hash: shape check refuses uppercase and 63 characters; duplicate refused 23505; default fills it`.
- `run_of_show_share_token_hash matches the shared vector`; `anon and authenticated cannot execute it`.
- `editor selects id, name, columns, kind; selecting token_hash gives 42501`.
- `reads: admin A sees the org A link; admin B, producer without the capability and the booked
  artist read zero link rows; anon gets 42501 on select`.
- `no direct writes: admin insert and update refused (no write policy)`; `sample guard still attached`.
Existing share link test files keep passing unchanged (the defaults cover their inserts).

## Task 2: `run-of-show-ops` and `_shared/shareLinks.ts` with Deno tests (owner: `supabase/functions/run-of-show-ops/*`, `supabase/functions/_shared/shareLinks.ts` + `shareLinks.test.ts`)

Lands `_shared/shareLinks.ts` first (task 3 imports it). Deno tests first:
- shareLinks: `newShareToken is 64 lowercase hex and differs per call`; `hashShareToken matches the
  SQL vector`; `visibleLinkKeys matches the pgTAP fixtures`; `normalizeLinkColumns adds title,
  dedupes, drops unknown keys, refuses artists, refuses 17`.
- create: `stores token_hash = hash of the returned token and no token field`; `answer carries the
  token, name, columns, kind`; `kind timer gives 400 invalid_kind and writes nothing`; `kind
  bogus gives 400 invalid_kind`; `kind sheet accepted`; `columns omitted defaults to the sheet's
  visible keys without artists`; `columns with artists gives 400 invalid_columns`; `name trimmed,
  blank stored as null, 61 characters gives 400 invalid_name`; `share_files true gives 400 bad_request`.
- update: `updates name and columns of a live link and answers without a token`; `kind timer gives
  400 invalid_kind`; `no field gives 400 bad_request`; `revoked link and expired link give 409
  link_inactive`; `org comes from the link row, a body org_id is ignored`; `401 before any lookup`;
  `producer without the capability 403`; `admin of another org 403`; `sample org 403
  sample_read_only`; `share links off 403 share_links_disabled`; `entitlement off 403`.
- `no console line contains the token or its hash` (spy on console.error/log across a failing insert).
Then `index.ts`: parse and gate as above; update the header comment (actions, hashing).

## Task 3: `run-of-show-view` with Deno tests (owner: `supabase/functions/run-of-show-view/*`)

Starts once task 2's `_shared/shareLinks.ts` exists. Deno tests first:
- index: `looks the link up by token_hash, never by token` (the fake answers only `{ token_hash }`);
  `unknown token 404`; `timer link 404 until B2`; `throttle still runs before hashing`;
  `revoked, expired, entitlement off and sharing off unchanged`; `a 304 is never sent for a revoked
  link` (kept); `no log line contains the token`.
- snapshot: `link narrows columns: visible and chosen only`; `title shown although missing from the
  link list`; `column hidden on the sheet but chosen is absent, and present again when the sheet
  shows it`; `artists never, even if a row of old data lists it`; `cells only for shown keys`
  (payload guard updated); `title hidden on the sheet blanks item titles`; `12 cell cap after the
  filter`; `etag changes when link columns change, not when their order does`.
Then `snapshot.ts` (`linkColumns` input, filter in `publicColumns`, `EtagParts.linkColumns`) and
`index.ts` (hash, select, kind check, header comment).

## Task 4: data layer, hooks, pure helpers (owner: `src/data/runOfShow.ts` + test, `src/hooks/useRunOfShow.ts`, `src/lib/runOfShow/linkColumns.ts` + test, `src/lib/runOfShow/errors.ts` + `errors.test.ts`)

Lands first among the frontend tasks. Vitest first: `fetchRunOfShowShareLinks selects id, name,
columns, kind, expires_at, created_at and never token or token_hash` (supabaseFake);
`createRunOfShowShareLink sends name, columns and kind sheet and returns the token`;
`updateRunOfShowShareLink sends link_update with link_id, name, columns`; `ops error codes rethrown`;
linkColumns: `default choice is every visible column but artists`; `rows: title locked_on, artists
locked_off, hidden column hidden_on_sheet`; `count 3 of 5 with one chosen column hidden on the
sheet not counted`; `toggle keeps a hidden chosen key`; `title cannot be toggled off`; errors:
`each new code maps to its key` (`errorKeys.i18n.test.ts` then needs task 5's strings).

## Task 5: Share dialog UI (owner: `ShareRunOfShowDialog.tsx` + test, new `ShareLinkColumnsList.tsx`, new `ShareLinkColumnsDialog.tsx`, `RunOfShowTab.tsx`, `RunOfShowPage.tsx` (pass the sheet), `src/i18n/locales/{en,de}/runOfShow.json`, `e2e/run-of-show.spec.ts`)

- The dialog takes `sheet` (columns, builtin_columns, column_order) and builds `allColumns` once
  with `useBuiltinColumnLabels`.
- Create form (card 6): Name `Input` (label "Name", placeholder "Optional, for example Lighting
  desk"), the existing Expires picker, "What viewers see" (`Eyebrow`) with the count
  "N of M columns" (`<Metric>` for both numbers), one `Switch` row per column from
  `ShareLinkColumnsList`: Title on and disabled with "always shown"; a column hidden on the sheet
  disabled with a muted "hidden in the sheet"; Artists off and disabled on `bg-well-tint` with
  "{{Artist}} names never appear on links". The existing warning line, then Cancel and Create link.
- Copy it now step: after create the body shows the link in `<Token>`, a Copy button (auto copy is
  tried first, as today), "Copy it now. The full link is shown only this once.", and Done back to
  the list. The raw token lives only in dialog state, keyed by link id; closing the dialog drops it.
- Active list rows: title is the name, or "Expires <date>" when unnamed; subline
  "Expires <date> · N of M columns". Buttons: Copy (only for links created while this dialog is
  open), otherwise "Make a new link" with the note "This link can no longer be copied."; Columns;
  Revoke. Make a new link creates a link with the same name, columns and last day (the default
  day when that is out of range), then shows the Copy it now step. It revokes nothing.
- Columns dialog (card 7): title is the link name (or "Link that expires <date>"), the text
  "Changes reach open pages within {{seconds}} seconds." (`PUBLIC_REVOKE_LAG_SECONDS`), the same
  switch list, Cancel and Save (disabled until something changed), Save calls
  `useUpdateRunOfShowShareLink`.
- Copy keys under `runOfShow:share.*` plus the four `errors.share*` keys, EN and DE together, Du,
  no dashes, vocabulary variables; `createdNotCopied` stops saying "copy it from the list".
- Tests first: `name optional with placeholder`; `switch list in sheet order with count 3 of 4`;
  `title locked on with always shown`; `hidden column listed, disabled, hidden in the sheet`;
  `artists row locked off with the never appear text`; `create sends trimmed name and chosen
  columns`; `Copy it now step shows the url and copies`; `older row shows Make a new link and no
  Copy`; `Make a new link sends the same name and columns and shows Copy it now`; `Columns dialog
  titled with the name, lag text, Save sends only columns, Cancel sends nothing`; `unnamed row
  titled by expiry`; `invalid_columns error toasts its message`. e2e: read the URL from the Copy it
  now step; switch one visible column off before creating and assert its value is absent on the
  share page (the hidden column assertion stays).

## Task 6: share page, help, changelog, Trust, privacy, system map (owner: `src/pages/RunOfShowSharePage.tsx` + test, `src/lib/help/items.ts`, `public/changelog.md` + `.json`, `src/lib/trust/facts.ts`, `docs/legal/privacy-policy.{en,de}.md`, `docs/system-map.md`, `src/data/systemMap.ts`, `docs/adr/README.md`)

- Share page: A1 already renders `snapshot.columns` as label and value pairs on a phone. Tests first:
  `phone layout shows only the snapshot's columns as label and value pairs`; `no column count
  anywhere on the page`. Code changes only if a test fails.
- Help (EN and DE, Du): the share entry gains name, "choose what viewers see", "a link can be
  copied only right after you create it; for an older link choose Make a new link". The built-in
  columns entry gains "Each share link can show fewer columns, never more than the sheet".
- Changelog: open a `## 2.1.0 — <merge day>` block (see decisions) with `### Improved` bullets for
  per-link columns and names, and "links made before this update keep working but can no longer be
  copied; make a new one". Regenerate with `deno run --allow-read --allow-write scripts/changelog-to-json.ts`.
- Trust share links row: holders read only the columns chosen for that link; comment cites both
  migrations and that only a SHA-256 of each token is stored. Run `npm run sync:mirrors` for
  `public/trust.json`.
- Privacy 3.8 (EN and DE): the link shows the columns the creator chose; the Service keeps only a
  hash of the link, so it can be copied only when it is made. Retention unchanged.
- System map (both files): `run-of-show-ops` gains `link_update`, `invalid_kind`, `token_hash`
  insert; `run-of-show-view` looks links up by hash and filters columns per link. ADR README: the
  share link sentence says tokens are stored hashed.
- PostHog scrubbing (`posthog.ts` `before_send`) needs no change: the route and token shape are
  unchanged and its tests already cover `/run-of-show/share/:token`.

## Parallel plan

Task 1 and task 4 start together. Task 2 starts with task 1 and lands `_shared/shareLinks.ts`
first; task 3 starts once that file exists. Tasks 5 and 6 start once task 4's exports are in.
B2 conflicts with tasks 3 and 5 files and starts after A2 merges.

## What B2 and C5 inherit

B2 adds `"timer"` to `ENABLED_LINK_KINDS`, deletes the `invalid_kind` tests for timer (keeps
`bogus`), replaces the view's timer 404, and keys its new throttle buckets by `hashShareToken`
output (never the raw token). C5 lifts the `share_files: true` refusal and adds the dialog switch.

## Verification

```bash
npx vitest run src/lib/runOfShow src/components/runOfShow src/data/runOfShow.test.ts src/pages src/lib/help src/lib/trust src/i18n
npx tsc -p tsconfig.app.json --noEmit && npx tsc -p tsconfig.tools.json --noEmit
deno check --node-modules-dir=none supabase/functions/run-of-show-ops/index.ts supabase/functions/run-of-show-view/index.ts
deno test --allow-all supabase/functions/run-of-show-ops/ supabase/functions/run-of-show-view/ supabase/functions/_shared/shareLinks.test.ts
npm run sync:mirrors:check && npm run lint && npm run verify:fast
supabase test db   # local stack: the new file and every run_of_show_* file
```

Old link check on the local stack: on A1, `npm run local:reset`, create a link, keep its URL;
check out A2, `supabase migration up`, open the URL (200, the columns visible on the sheet);
the dialog shows the row with "Make a new link" and no Copy; `select token from
run_of_show_share_links` fails (column does not exist).
PR template: public link item filled (links narrow columns; old links stay live). Help entry
updated; "No mini." change: the run of show mini does not mention links.

## Decisions made here that Stefan has not seen

1. Deploy window: the migrations apply on merge and the edge functions deploy after CI, so for
   a few minutes the old functions query a dropped `token` column and share pages and link
   creation fail. Accepted because the module ships dark; merge outside show hours.
2. Backfilled links always include Title, even where the sheet hides it at that moment (Title is
   locked on; the sheet still hides it).
3. "M" in "N of M columns" counts columns visible on the sheet except Artists; hidden ones do not count.
4. Make a new link copies the name, columns and last day and leaves the old link live.
5. A copied link is copyable only while the dialog stays open; closing it forgets the token.
6. No rename in the Columns dialog (`link_update` accepts a name, the UI does not offer it yet).
7. Name at most 60 characters; `share_files: true` refused until C5; `link_update` never changes expiry.
8. Editors can no longer read `token_hash` (column grants), although it is not a credential.
9. Durations reach the page only when the link shows Time or Length, and session starts only when it shows Time (review fix on PR 432, carried here per link).
10. Changelog: Stefan (2026-12-16) chose to fold phase 2 into the 2.0.0 entry; no 2.1.0 block.
