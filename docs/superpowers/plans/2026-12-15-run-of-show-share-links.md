# Run of show: share links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship spec Phase 1 PR 5: an editor creates a read-only link to a date's run of show, with an expiry, copies it, lists the active links and revokes them. Anyone with the link opens a phone-friendly public page with no login that shows the running order (no artist names), refreshes itself every 30 seconds, and explains an expired, revoked or unknown link. Still dark behind the `run_of_show` entitlement.

**Architecture:** Two new edge functions. `run-of-show-ops` (JWT, `link_create` and `link_revoke`) writes `run_of_show_share_links` with the service-role client after `requireOrgRole`, `requireFeature` and, for a producer, `requireCapability`. `run-of-show-view` (`verify_jwt = false`, GET) throttles per IP, resolves the token, checks revoked, expired and the entitlement, then answers `304` or a curated snapshot with `Cache-Control: private, max-age=15` and an `ETag` built from the sheet, show date and show `updated_at`. One migration adds a small per-IP throttle table with a service-role-only claim RPC and an hourly prune clock. The frontend lists links through the existing RLS select, adds a share dialog to the cockpit tab and the editor header, and a public page at a new route that renders the snapshot with the existing `RunOfShowReadTable` and `timing.ts`. The Trust Center, the privacy policy and the system map change in the same PR.

**Tech Stack:** Supabase Postgres + pgTAP, Deno edge functions (`_shared/deps.ts` DI, `_shared/testing.ts` fakes), React 18, TypeScript, react-query v5, shadcn primitives in `src/components/ui`, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (sections Public share function, Screens, Gating and access, Data model). Earlier plans: `2026-12-15-run-of-show-foundation.md`, `2026-12-15-run-of-show-editor.md`, `2026-12-15-run-of-show-copy.md`.

## Global Constraints

- Read `CLAUDE.md` and `docs/ui-conventions.md` before any UI work. Use primitives from `src/components/ui` (`Dialog`, `Button`, `Popover`, `Calendar`, `EmptyState`, `Metric`, `Token`, `Eyebrow`, `SegmentedControl`, `Skeleton`, `Alert`, `Table`). No raw values; `eslint/ui-conventions.js` runs at `--max-warnings 0`. One primary button per view.
- Times, durations and dates render as `<Metric>`. The share URL is a machine token: `<Token>`. Calendars pass `weekStartsOn={1}`.
- All copy goes through `t()` in the `runOfShow` namespace (new `share.*` and `public.*` keys), EN and DE key-for-key. German uses Du. No em or en dashes, no exclamation marks, no emoji. Domain nouns are vocabulary variables (`{{artist}}`, `{{Show}}`); runtime variables never reuse a vocabulary key name (use `dateLabel`, `showTitle`, `venueName`, `seconds`).
- The share button, the dialog and the link list exist only for editors (admin, or producer with `useCan('edit_run_of_show')`, the same `canEdit` the editor uses). The edge function and RLS are the real gate.
- The public snapshot never carries artist names, row artist links, emails, phones, fees, booking statuses, row ids, sheet ids, show date ids, org ids or the token. The exact key set is pinned by a test (Task 3).
- The org of a link is always derived server-side from the sheet or the link row, never taken from the request body.
- Query keys stay under `['run-of-show', ...]`: links are `['run-of-show', 'share-links', sheetId]`, the public snapshot is `['run-of-show', 'public', token]`. Link mutations bust `['run-of-show', 'share-links']`.
- Never hand-edit existing migrations or `src/integrations/supabase/types.ts`. The throttle RPC is called only by the edge function, through a narrow local cast (same idea as `callPendingRpc` in `src/data/runOfShow.ts`), with a delete-at-next-regen comment.
- New functions get `[functions.run-of-show-ops] verify_jwt = true` and `[functions.run-of-show-view] verify_jwt = false` in `supabase/config.toml`.
- Edge functions export `handle(req, deps)` and wire `Deno.serve` only under `import.meta.main`; tests use `makeFakeDeps` and `makeRequest` from `_shared/testing.ts`; CORS and JSON through `_shared/http.ts`; auth through `_shared/auth.ts`, `_shared/entitlements.ts`, `_shared/capabilities.ts`.
- Tests import the real module; data tests use `src/test/supabaseFake.ts`; component tests use `src/test/renderWithProviders.tsx`. No `vi.mock('@/integrations/supabase/client')`, no `any`.
- Never commit `package.json`, `package-lock.json` or `deno.lock` changes produced locally (`git checkout deno.lock` after every Deno run).
- Environment limits for verification in this sandbox: `xlsx` is not installed, so `npx tsc -p tsconfig.app.json --noEmit` shows 5 known errors in `parseSheet.ts` and a few vitest files fail for the same reason; any other error is real. Deno tests need `--import-map=/home/user/pgtap-env/deno-import-map.json`. pgTAP runs with `/home/user/pgtap-env/reset.sh` (fresh database, all migrations) then `/home/user/pgtap-env/run.sh <files>`. CI is the gate for anything that cannot run here; say so in the report.
- No page mini, help center entry, changelog or version bump: spec PR 8 owns them. The PR says "No mini: lands with PR 8 (module is dark)." and "No help center impact: help lands with PR 8 (module is dark)." The Trust Center line and the privacy wording ship here, because the spec says the link never ships without them.

## Decisions made in this plan (flagged for the owner)

1. **Public route:** `/run-of-show/share/:token` (`ROUTES.RUN_OF_SHOW_SHARE`). It reads as what it is for crew who see the URL, and React Router ranks it apart from the protected `/run-of-show/:showDateId`. Alternative: a short `/r/:token`.
2. **Expiry:** the dialog picks a calendar day; the link expires at the end of that day, Europe/Berlin (the edge computes it, so the browser time zone never matters). Default: the day after the show date. If that is already past, tomorrow. Latest allowed: 90 days from today. Earliest: today. The table default (`now() + 14 days`) is never used, because the function always sets `expires_at`.
3. **At most 10 active links per sheet** (`409 too_many_links`), so a stuck button or a script cannot mint thousands of live tokens. Revoked and expired links do not count.
4. **No `link_list` action:** the dialog lists links through the existing RLS select policy (admin, or producer with the capability), so no service-role read is needed for it.
5. **The view is a GET with the token in the query string** (`run-of-show-view?token=...`), not a POST like `sandbox-view`. Only a GET lets the browser honour `Cache-Control: private, max-age=15` and revalidate with `If-None-Match` on its own, so polling costs a `304` and no client code handles conditional requests. The token then appears in Supabase's edge request logs; it already appears in the page URL (Vercel access logs, browser history), both logs are readable only by project staff, and the token is stored as is anyway (spec), so this adds no new class of exposure. The function still answers a client-sent `If-None-Match` itself, so it works if a gateway strips caching.
6. **Revoke lag stated in the dialog:** "A page that is already open can keep showing it for up to 45 seconds." The page polls every 30 seconds and a browser may reuse a response for 15 seconds, so 45 is the honest worst case; a new visitor is refused at once. (The carried review note said "up to 15 s"; that is only the cache half.)
7. **Per-IP throttle:** 120 requests per IP per minute (fixed window), enough for 40 phones on one venue network polling twice a minute with room for reloads; over it answers `429 rate_limited` with `Retry-After: 60`. The client IP is read from `cf-connecting-ip` first, then `x-real-ip`, then the leftmost `x-forwarded-for` entry (client-controlled behind Cloudflare, so a last resort only), and IPv6 is bucketed by /64. The function logs once per instance which of those header names are present (never values) so the owner can confirm on the deployed function. The IP is never stored: the key is an HMAC-SHA-256 of the IP, keyed by a subkey derived from `SUPABASE_SERVICE_ROLE_KEY` (so no new secret to set; rotating that key only resets the counters). Entries are deleted by an hourly pg_cron job once their window is over an hour old. The throttle fails open (logs and serves) when its RPC errors, because it protects availability and is not an access check. Because a keyed IP hash is still pseudonymous personal data, the privacy policy (EN and DE) and the Trust Center retention table gain a line for it (Task 7). Alternative without any IP data: throttle per token plus one global bucket for unknown tokens; rejected because one abusive client could then lock a whole crew out of a valid link.
8. **Language and vocabulary on the public page:** the snapshot carries the org's `orgKind` (so `{{artist}}` and friends read in the org's words) and `allowGerman` (the `language_packages` entitlement). The page follows the visitor's language only when German is allowed, otherwise English, the same rule `AppLayout` applies, without touching the visitor's stored language.
9. **What the snapshot holds:** show program and sub program, date, venue, the date's session start times, visible columns (key, label, width, in order), rows (position, kind, title, duration, cells of visible columns only, strings only), the sheet's `updated_at` as "last updated", `orgKind` and `allowGerman`. No planned duration (the page shows the total, not over or under), no city, no ids at all (rows are keyed by position).
10. **Revoke has no confirm step:** revoking is one click with a toast; a new link can be created at once. Creating a link has no confirm step either, but the dialog shows the "everyone with the link sees everything typed in the sheet" warning above the create button at all times.
11. **System map:** both functions and the prune clock go on `docs/system-map.md` and `src/data/systemMap.ts`, although the `sandbox-view` precedent is not on the map: share links are a product feature, not a sales tool, and the prune is a clock.

## Review Focus

1. A revoked link, an expired link, an unknown token and a link whose org has the entitlement switched off never return any sheet content and never answer `304`, whatever `If-None-Match` says (Deno, Task 3).
2. The snapshot holds exactly the allowed keys at every level and nothing from `run_of_show_row_artists`, `artists` or `bookings` is ever read by the view function; a hidden column's cells never leave the server (Deno, Task 3).
3. A producer without "Edit run of show", a producer or admin of another org, an artist, an unauthenticated caller and any caller on a sample org are refused by both `link_create` and `link_revoke` with nothing written, and the org always comes from the sheet or link row (Deno, Task 2).
4. Deleting a row, changing a column, moving a session time and renaming the show each change the ETag (Deno with fakes, and pgTAP showing the `updated_at` bumps, Tasks 1 and 3).
5. The public page renders cells as plain text: an HTML or markdown injection string shows literally and creates no element (vitest, Task 6).

---

### Task 1: Database: public link throttle, prune clock, share link and ETag tests

**Model:** opus (security-sensitive SQL: grants, service-role-only RPC, RLS assertions).

**Files:**
- Create: `supabase/migrations/<UTC timestamp>_run_of_show_share_links.sql` (timestamp from `date -u +%Y%m%d%H%M%S`; must sort after `20261215184315_run_of_show_copy.sql`)
- Create: `supabase/tests/run_of_show_share_links.test.sql` (fixtures and `plan(n)` style from `supabase/tests/run_of_show_rls.test.sql`)

**Interfaces (produced):**
- Table `public.public_link_throttle (bucket text primary key, window_start timestamptz not null default now(), hits int not null default 1)`, index on `window_start`. RLS enabled with no policies, `revoke all ... from anon, authenticated`, `grant all ... to service_role` (the `auth_link_throttle` idiom in `20260809170000_auth_link_throttle.sql`). It has no `org_id`, so no `org_isolation` policy and no sample guard (comment why, as that migration does).
- `public.claim_public_link_slot(p_bucket text, p_limit int, p_window_seconds int) returns boolean`, `security definer`, `set search_path = public`. One statement: `insert ... on conflict (bucket) do update` that starts a new window (`window_start = now(), hits = 1`) when `window_start < now() - make_interval(secs => p_window_seconds)`, else `hits = hits + 1`; returns `hits <= p_limit`. `revoke all ... from public, anon, authenticated; grant execute ... to service_role`.
- pg_cron job `prune-public-link-throttle`, `'47 * * * *'`, body `delete from public.public_link_throttle where window_start < now() - interval '1 hour'` (direct SQL, the `prune-airtable-sync-record-log` idiom; unschedule first if it exists, as that migration does).

- [ ] **Step 1: Write the failing pgTAP test** `run_of_show_share_links.test.sql`. Reuse the org, admin, producer, artist and sheet fixtures pattern of `run_of_show_rls.test.sql` (own uuids). Assert:
  - Share link visibility: `has_table_privilege('anon', 'public.run_of_show_share_links', 'SELECT')` is false and a `SELECT` as `anon` throws `42501`; a booked (confirmed) artist sees 0 rows; a producer with `producer_can_edit_run_of_show` off sees 0 rows; a producer with it on and an admin see the link; an admin of another org sees 0. (Some of these exist in `run_of_show_rls.test.sql`; this file restates them next to the anon case so the share link guarantees live in one place.)
  - Throttle grants: `anon` and `authenticated` cannot `SELECT` `public_link_throttle` and cannot execute `claim_public_link_slot` (`has_function_privilege` false); `service_role` can.
  - Throttle behaviour (as `service_role`): three claims with `p_limit => 2` return true, true, false; after `UPDATE public_link_throttle SET window_start = now() - interval '61 seconds'` (as `postgres`) the next claim returns true and `hits` is 1; a different bucket is independent.
  - The prune job exists in `cron.job` with that schedule (skip with a `pass` if the stand-in cluster has no `cron` schema; check how existing tests treat cron).
  - ETag sources bump. `now()` is constant inside the test transaction, so first set the timestamp to `'2000-01-01'` as `postgres`, then act as admin, then assert it moved: deleting a row bumps `run_of_show_sheets.updated_at`; `update_run_of_show_column` (rename) bumps it; inserting a row bumps it; changing `show_dates.session_1` bumps `show_dates.updated_at`; changing `shows.program` bumps `shows.updated_at`.
- [ ] **Step 2: Run it to see it fail.** `/home/user/pgtap-env/reset.sh` then `/home/user/pgtap-env/run.sh supabase/tests/run_of_show_share_links.test.sql`. Expected: fails on the missing table and function (the ETag assertions may already pass; that is fine, they guard the triggers this PR relies on).
- [ ] **Step 3: Write the migration** with the three pieces above and a header comment explaining the throttle (why the key is an HMAC computed at the edge, why it fails open, why rows live at most about two hours).
- [ ] **Step 4: Run** `reset.sh`, then `run.sh supabase/tests/run_of_show_share_links.test.sql supabase/tests/run_of_show_rls.test.sql supabase/tests/run_of_show_review_fixes.test.sql supabase/tests/run_of_show_editor.test.sql supabase/tests/run_of_show_copy.test.sql`. Expected: all pass.
- [ ] **Step 5: Commit** `add public link throttle for run of show share links`.

### Task 2: `run-of-show-ops` edge function

**Model:** opus (service-role writes behind hand-built auth gates).

**Files:**
- Create: `supabase/functions/run-of-show-ops/index.ts`, `index.test.ts`
- Create: `supabase/functions/run-of-show-ops/expiry.ts`, `expiry.test.ts`
- Modify: `supabase/config.toml` (`[functions.run-of-show-ops]`, `verify_jwt = true`)

**Interfaces (produced):**
- Request `POST { action: "link_create", sheet_id: string, expires_on?: "YYYY-MM-DD" }` answers `200 { ok: true, link: { id, token, expires_at } }`.
- Request `POST { action: "link_revoke", link_id: string }` answers `200 { ok: true }` (idempotent: an already revoked link is still 200).
- Errors: `400 bad_request` (unknown action, missing or malformed ids, malformed `expires_on`), `400 invalid_expiry` (before today or after today + 90 days, Berlin calendar), `401`/`403` from the gates, `403 sample_read_only`, `403 feature_disabled`, `403 capability_disabled`, `404 not_found` (sheet or link does not exist), `409 too_many_links`, `500` on a write error (message logged, generic body).
- `expiry.ts`: `berlinEndOfDay(date: string): Date` (the instant 24:00 Europe/Berlin of that calendar day), `defaultExpiryDay(showDate: string, now: Date): string` (the day after the show date, or tomorrow in Berlin if that is not after today), `isAllowedExpiryDay(day: string, now: Date): boolean` (today to today + 90, Berlin). Reuse `berlinDateKey` from `_shared/tierFill.ts` for "today in Berlin".

**Order of work in `handle`:**
1. `OPTIONS` gives `preflight()`; anything but `POST` gives `405`. Parse JSON (`400` on failure); validate `action` and ids (uuid shape).
2. Resolve the org server-side: `link_create` reads `run_of_show_sheets` (`org_id`, `show_date_id`) and then `show_dates.date`; `link_revoke` reads `run_of_show_share_links.org_id`. Missing gives `404 not_found`. A body `org_id` is ignored (test it).
3. Gate, the `close-offer-tier` pattern: `requireOrgRole(org, ['admin'])`; if that fails and `isSampleRefusal` says so, return it; else `requireOrgRole(org, ['producer'])` then `requireCapability(deps, org, 'producer_can_edit_run_of_show')`. Then `requireFeature(deps, org, 'run_of_show')`. (`requireOrgRole` already returns `403 sample_read_only` for a sample org; super-admins pass the admin branch.)
4. `link_create`: compute the day (`expires_on` or `defaultExpiryDay`), check `isAllowedExpiryDay`, count active links of the sheet (`revoked_at is null and expires_at > now`) and refuse at 10, then `insert { sheet_id, expires_at: berlinEndOfDay(day), created_by: userId }` with `deps.admin` and `select("id, token, expires_at")`. `org_id` is derived by the existing trigger; do not send it.
5. `link_revoke`: `update { revoked_at: deps.now() }` where `id = link_id` and `org_id = org` and `revoked_at is null`.

- [ ] **Step 1: Write failing `expiry.test.ts`:** end of day in winter (UTC+1) and summer (UTC+2) and on both DST switch days; default for a future show date is the next day; default for a past show date is tomorrow; allowed range edges (today allowed, yesterday not, today + 90 allowed, + 91 not), all computed with an injected `now`.
- [ ] **Step 2: Write failing `index.test.ts`** with `makeFakeDeps`: admin creates a link (insert payload has the sheet id, `created_by` and the Berlin end of the default day, no `org_id`); producer with the capability creates and revokes; **producer with the capability off gets `403 capability_disabled` on both actions and no insert or update is recorded**; producer or admin of another org gets `403`; no `Authorization` gives `401`; sample org gives `403 sample_read_only` on both actions with nothing written; entitlement off gives `403 feature_disabled` on both; unknown sheet or link gives `404`; a body `org_id` of another org changes nothing (the gate is asked about the sheet's org); `expires_on` out of range gives `400 invalid_expiry`; the eleventh active link gives `409 too_many_links`; revoke filters on `org_id` and `revoked_at is null`; `GET` gives `405`.
- [ ] **Step 3: Run them to see them fail:** `deno test --allow-all --node-modules-dir=none --import-map=/home/user/pgtap-env/deno-import-map.json supabase/functions/run-of-show-ops/`, then `git checkout deno.lock`.
- [ ] **Step 4: Implement** `expiry.ts` and `index.ts`, add the `config.toml` block. Header comment: why service role, why the org comes from the row, the gate order.
- [ ] **Step 5: Run** the tests again and `deno check --node-modules-dir=none supabase/functions/run-of-show-ops/index.ts` (add the same `--import-map` if resolution fails), then `git checkout deno.lock`. Expected: pass.
- [ ] **Step 6: Commit** `add run of show share link ops function`.

### Task 3: `run-of-show-view` public edge function

**Model:** opus (unauthenticated endpoint, payload curation, cache semantics).

**Files:**
- Create: `supabase/functions/run-of-show-view/index.ts`, `index.test.ts`
- Create: `supabase/functions/run-of-show-view/snapshot.ts`, `snapshot.test.ts` (pure: build snapshot, ETag, `If-None-Match` match, IP extraction)
- Modify: `supabase/config.toml` (`[functions.run-of-show-view]`, `verify_jwt = false`)

**Interfaces (produced):**
- `GET run-of-show-view?token=<64 lowercase hex>`.
- `200 { ok: true, snapshot: RunOfShowPublicSnapshot }` with `Cache-Control: private, max-age=15`, `ETag: W/"<hex>"`, `Access-Control-Expose-Headers: ETag` plus `corsHeaders`.
- `304` (no body, same `ETag`, `Cache-Control` and CORS headers) when `If-None-Match` lists the current ETag (also `W/` and strong forms, comma lists).
- `404 { ok: false, reason: "not_found" }`, `410 { ok: false, reason: "revoked" | "expired" }`, `429 { ok: false, reason: "rate_limited" }` with `Retry-After: 60`, `400 { ok: false, reason: "bad_request" }`, `405`. Every non-200 answer carries `Cache-Control: no-store`.
- The snapshot type, defined once in `snapshot.ts` and mirrored by hand in `src/data/runOfShow.ts` (Task 4), with this exact shape:

```ts
export interface RunOfShowPublicSnapshot {
  show: { program: string | null; subProgram: string | null };
  date: string;                       // YYYY-MM-DD
  venue: string | null;
  sessions: { number: 1 | 2 | 3; start: string }[]; // only set sessions, in order
  columns: { key: string; label: string; width: number }[]; // visible only, sheet order
  rows: {
    position: number;
    kind: "item" | "section" | "note";
    title: string;
    durationSeconds: number | null;
    cells: Record<string, string>;    // visible column keys only, string values only
  }[];
  updatedAt: string;                  // run_of_show_sheets.updated_at
  orgKind: "production" | "staffing";
  allowGerman: boolean;               // language_packages entitlement
}
```

**Order of work in `handle`** (every check before the 304 shortcut):
1. `OPTIONS` gives `preflight()`; anything but `GET` gives `405`.
2. Throttle: bucket `ros-view:` + hex HMAC-SHA-256 of the client IP (`cf-connecting-ip`, else `x-real-ip`, else the leftmost `x-forwarded-for` entry as a last resort because the client controls it; IPv6 collapsed to its /64; `unknown` when absent), keyed by HMAC-SHA-256(`SUPABASE_SERVICE_ROLE_KEY`, `"public-link-throttle"`). Call `claim_public_link_slot(bucket, 120, 60)` through a narrow cast. `false` gives `429`; an RPC error is logged and the request continues (decision 7). The raw IP is never logged or stored.
3. Token: must match `/^[0-9a-f]{64}$/`, else `404 not_found` with no table read.
4. Link: `run_of_show_share_links` `select("org_id, sheet_id, expires_at, revoked_at")` `eq("token", token)` `maybeSingle()` with `deps.admin`. Missing gives `404`; `revoked_at` gives `410 revoked`; `expires_at <= deps.now()` gives `410 expired`.
5. Entitlement: `checkFeature(deps.admin, org, 'run_of_show')` false (or erroring, it fails closed) gives `410 revoked`, the same body a revoked link gets.
6. Header data: the sheet (`updated_at, columns, show_date_id`), its show date (`date, venue, session_1, session_2, session_3, updated_at, show_id`), the show (`program, sub_program, updated_at`), `organizations.org_kind`, and `checkFeature(..., 'language_packages')`. A missing sheet or date gives `404 not_found`.
7. ETag = `W/"` + first 32 hex of SHA-256 over `[SNAPSHOT_VERSION, sheet.updated_at, showDate.updated_at, show.updated_at, orgKind, allowGerman].join("|")` + `"`. `SNAPSHOT_VERSION` is a constant bumped whenever the snapshot shape changes. If `If-None-Match` matches: `304`.
8. Rows: `run_of_show_rows` `select("position, kind, title, duration_seconds, cells")` `eq("sheet_id", ...)` `order("position")` `limit(300)`; columns are capped to the first 12 visible. Build the snapshot with the pure `buildPublicSnapshot` (drops hidden columns and non-string cell values, keeps only listed keys). `200`.

- [ ] **Step 1: Write failing `snapshot.test.ts`:** `buildPublicSnapshot` keeps only visible columns in order and only their cells; drops non-string cell values and cell keys of unknown columns; maps `duration_seconds` to `durationSeconds` and `sub_program` to `subProgram`; sessions skip nulls and keep numbers; `etagFor` changes when any one input changes and is stable otherwise; `ifNoneMatchHits` handles `W/` and strong forms, comma lists, `*` (a hit, per RFC 9110, which only a live link ever reaches) and garbage; `clientIp` takes the first `x-forwarded-for` entry.
- [ ] **Step 2: Write the payload guard test** in `snapshot.test.ts`, with this comment above it, verbatim in substance: "Tokens are stored unhashed (spec, Public share function). Adding any key here, a download, or artist names to the public view requires hashing `run_of_show_share_links.token` first and a privacy policy and Trust Center change. Do not update this list without that." It asserts the exact sorted key sets of the snapshot, `show`, each column, each row and each session against literal arrays.
- [ ] **Step 3: Write failing `index.test.ts`** with `makeFakeDeps` and `makeRequest({ method: "GET", url: ".../run-of-show-view?token=..." })`:
  - non-hex or short token: `404` and no table read; missing token: `400`.
  - unknown token `404`; revoked `410 revoked`; expired `410 expired`; entitlement off `410 revoked` (and `is_feature_enabled` erroring also gives `410 revoked`).
  - **revoked, expired and entitlement-off links never answer `304`**, even with an `If-None-Match` equal to the ETag the live link had a moment before.
  - live link: `200`, the headers above, the snapshot equals the expected object for a fixture with a hidden column, a section, a note, an item with cells on hidden and visible columns and a non-string cell.
  - same request with the returned ETag in `If-None-Match`: `304`, no body, rows never read (assert `run_of_show_rows` was not queried).
  - the fake's table log never contains `run_of_show_row_artists`, `artists` or `bookings`.
  - ETag changes when the sheet's `updated_at` changes (a deleted row), when the show date's `updated_at` changes (a moved session time), and when the show's `updated_at` changes; it does not change when nothing does.
  - throttle `false`: `429` with `Retry-After`, no link read; throttle RPC error: request still served; the RPC's bucket argument never contains the raw IP string.
  - `POST` gives `405`.
- [ ] **Step 4: Run them to see them fail** (same Deno command as Task 2 on `supabase/functions/run-of-show-view/`, then `git checkout deno.lock`).
- [ ] **Step 5: Implement** `snapshot.ts` and `index.ts` (header comment: public, `verify_jwt = false`, inline service-role reads like `sandbox-view`, no `SECURITY DEFINER` RPC for content, check order and why it precedes the 304), add the `config.toml` block.
- [ ] **Step 6: Run** the tests, `deno check` on the new `index.ts`, `git checkout deno.lock`. Expected: pass.
- [ ] **Step 7: Commit** `add public run of show view function`.

### Task 4: Data layer, hooks and public view adapter

**Model:** sonnet (mechanical, existing patterns).

**Files:**
- Modify: `src/data/runOfShow.ts`, `src/data/runOfShow.test.ts`, `src/hooks/useRunOfShow.ts`, `src/hooks/useRunOfShow.test.tsx`, `src/lib/runOfShow/errors.ts` + `.test.ts`, `src/i18n/locales/{en,de}/runOfShow.json`
- Create: `src/lib/runOfShow/publicView.ts` + `.test.ts`

**Interfaces (produced):**
- `export interface RunOfShowShareLink { id: string; token: string; expiresAt: string; createdAt: string }`
- `fetchRunOfShowShareLinks(client, { sheetId }): Promise<RunOfShowShareLink[]>`: table select, `revoked_at is null`, `expires_at > now` (ISO from an injected or current `Date`), newest first.
- `createRunOfShowShareLink(client, { sheetId, expiresOn }): Promise<RunOfShowShareLink>` and `revokeRunOfShowShareLink(client, { linkId }): Promise<void>`: `client.functions.invoke('run-of-show-ops', ...)`; a `FunctionsHttpError` is unwrapped from `context` like `fetchSandboxSnapshot` and rethrown as `Error(body.error)` so `runOfShowErrorKey` can map it.
- `export type RunOfShowPublicSnapshot` (same shape as Task 3) and `fetchRunOfShowPublicSnapshot(client, { token }): Promise<{ ok: true; snapshot: RunOfShowPublicSnapshot } | { ok: false; reason: 'not_found' | 'revoked' | 'expired' | 'rate_limited' }>`: `client.functions.invoke('run-of-show-view?token=' + encodeURIComponent(token), { method: 'GET' })`; unwrap 404, 410 and 429 bodies from `context`; anything else throws.
- Hooks: `useRunOfShowShareLinks(sheetId | null)`; `useCreateRunOfShowShareLink()` and `useRevokeRunOfShowShareLink()` on `useRunOfShowMutation` (busting `['run-of-show', 'share-links']`); `useRunOfShowPublicSnapshot(token)` with `refetchInterval` 30 000 ms while the last answer was `ok` or `rate_limited`, `false` once it is `not_found`, `revoked` or `expired`, `refetchOnWindowFocus: false`, `retry: 1`. On `rate_limited` keep showing the last snapshot (`placeholderData: keepPreviousData` style: keep the previous `ok` data in state) rather than swapping to an error.
- Error keys: `errors.tooManyLinks` (`too_many_links`), `errors.invalidExpiry` (`invalid_expiry`), `errors.linkFailed` (anything else from the ops function). EN and DE strings.
- `publicView.ts`: `publicViewRows(snapshot, anchor: string | null): RunOfShowViewRow[]` using `computeTimeline` (ids `p<position>`, `artists: []`), and `publicAnchor(snapshot, session: number): string | null`.

- [ ] **Step 1: Write failing tests:** each data function calls the right table, function name, method and body, maps snake_case, filters active links, unwraps the 404/410/429 bodies, and throws the client error otherwise; the hook stops polling after `revoked` and keeps the last snapshot on `rate_limited` (fake timers); `publicViewRows` gives clock times from the chosen session and relative times without one, and keeps cells.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npx vitest run src/data/runOfShow.test.ts src/hooks src/lib/runOfShow src/i18n` and `npx tsc -p tsconfig.app.json --noEmit` (only the 5 known `parseSheet.ts` errors). Expected: pass.
- [ ] **Step 4: Commit** `add run of show share link data access`.

### Task 5: Share dialog in the cockpit tab and the editor header

**Model:** sonnet.

**Files:**
- Create: `src/components/runOfShow/ShareRunOfShowDialog.tsx` + `.test.tsx`
- Modify: `src/components/runOfShow/RunOfShowTab.tsx` (+ test), `src/pages/RunOfShowPage.tsx` (passes the button through `RunOfShowHeader`'s `extraActions`), `src/config/app.config.ts` (`ROUTES.RUN_OF_SHOW_SHARE` and `runOfShowSharePath(token)`, needed for the URL), `src/i18n/locales/{en,de}/runOfShow.json`

**Behaviour:**
- A secondary "Share" button (lucide `Share2`, 16) for editors only, when the date has a sheet. In the cockpit tab it sits beside "Open editor" (which stays the one primary button). In the editor it goes in `extraActions`.
- The dialog, top to bottom: title "Share {{runOfShow}}" (module name from `TERMS.runOfShow`, not a vocabulary variable; pass it as `moduleName`); the warning (always visible): "Anyone with the link can read everything in this running order, including names or phone numbers typed into a cell. {{Artist}} names linked to rows are never shown."; the revoke note (decision 6): "Revoking stops the link for new visitors at once. A page that is already open can keep showing it for up to {{seconds}} seconds." with `seconds` from one exported constant (`PUBLIC_REVOKE_LAG_SECONDS = 45`, next to the poll and cache constants in `publicView.ts`).
- Create row: "Expires" with a `Popover` + `Calendar` (`weekStartsOn={1}`, days before today and after today + 90 disabled), default from the same rule as the edge (`defaultExpiryDay`; port it as a small pure function in `publicView.ts` with tests, or compute the default in the browser from the show date; the edge validates either way), a hint "Ends at midnight, Berlin time.", and the primary "Create link" button. On success the new link is copied to the clipboard and a toast says so (if the clipboard fails, toast that and leave the link visible).
- Active links list: each link's URL as `<Token>` (truncated), "Expires {{dateLabel}}" (`formatDateWithWeekday` or what the header uses), "Copy" and "Revoke" secondary buttons. Empty list: one muted line "No active links."
- Errors toast through `runOfShowErrorKey` (`errors.tooManyLinks`, `errors.invalidExpiry`, `errors.linkFailed`).
- Buttons are disabled while their mutation is pending.

- [ ] **Step 1: Write failing component tests:** non-editor sees no Share button in the tab or header; editor without a sheet sees none; the warning and the 45-second note are always in the dialog; create sends the sheet id and the chosen day; default day is the day after the show date; list shows only active links; copy writes `origin + runOfShowSharePath(token)`; revoke calls the mutation with the link id; `too_many_links` toasts the mapped text.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** the component tests, `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, `npx vitest run src/i18n`.
- [ ] **Step 4: Commit** `add run of show share dialog`.

### Task 6: Public page and route

**Model:** sonnet.

**Files:**
- Create: `src/pages/RunOfShowSharePage.tsx` + `.test.tsx`
- Create: `src/features/i18n/usePublicVocabulary.ts` + `.test.ts` (applies `VOCABULARY[orgKind]` through `applyVocabulary` on mount and resets to the production default on unmount, the `VocabularyBridge` cleanup idiom; forces English without touching the stored language when `allowGerman` is false, the `AppLayout` idiom)
- Modify: `src/App.tsx` (public route, no `ProtectedRoute`, no `AppLayout`, next to `ROUTES.SANDBOX`), `vercel.json` (headers for `/run-of-show/share/(.*)`: `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`), `src/i18n/locales/{en,de}/runOfShow.json`

**Behaviour:**
- Top bar like `SandboxViewerPage` (`StageMark` + `BrandWordmark`), no navigation, no login link.
- Header: show title (`showIdentityLabel`-equivalent from `program`/`subProgram`), date (`formatDateWithWeekday`), venue, "Last updated {{time}}" (`<Metric>`, the existing timestamp helper in `src/lib/dates.ts`), total duration (`<Metric>`, `formatDuration(totalSeconds(...))`). A `SegmentedControl size="sm"` session switch when there are two or three sessions (labels from the existing `tab.sessionCaption` style keys); one session shows its start; none shows the existing relative-times caption.
- Body: `RunOfShowReadTable` with `showArtists={false}`, the snapshot's columns, rows from `publicViewRows`, inside a horizontal scroll container so a phone scrolls sideways instead of squeezing columns; column widths from the snapshot as the editor grid applies them.
- States through `EmptyState` with an explicit `reason` (no action exists for a stranger): `not_found` ("This link does not exist." / reason "Check that you copied the whole link."), `revoked` ("This link was switched off." / "Ask the person who sent it for a new one."), `expired` ("This link has expired." / same reason). Loading: `Skeleton`. A thrown error: `Alert variant="destructive"` with a retry button. `rate_limited` before any snapshot arrived: a calm "Too many requests from your network. Trying again shortly." line; after one arrived, keep showing it.
- Cells, titles and labels are React text children only: no `dangerouslySetInnerHTML`, no markdown renderer.

- [ ] **Step 1: Write failing tests** (render with a fake client answering `functions.invoke`): the three end states show their copy and no table; a live snapshot shows title, date, venue, rows, only the visible columns it was given and no artist column; with two sessions the switch moves the first item's start time and nothing else; **a cell and a title holding `<img src=x onerror=alert(1)>` and `**bold** [link](https://example.com)` render as that literal text, and the page contains no `img`, `strong` or `a` element from them**; `allowGerman: false` renders English even with the stored language set to German; `orgKind: 'staffing'` changes a vocabulary word in the page copy; unmount restores the production vocabulary.
- [ ] **Step 2: Implement** the hook, page, route and `vercel.json` headers.
- [ ] **Step 3: Run** the tests, `npm run lint`, `npx tsc -p tsconfig.app.json --noEmit`, `npx vitest run src/i18n`.
- [ ] **Step 4: Commit** `add public run of show page`.

### Task 7: Trust Center, privacy policy, system map and PR template

**Model:** sonnet (text with tests; review against the code for accuracy).

**Files:**
- Modify: `src/lib/trust/facts.ts`, `public/trust.json` (regenerated by `npm run sync:mirrors`, never by hand)
- Modify: `docs/legal/privacy-policy.en.md`, `docs/legal/privacy-policy.de.md` (sections 3.6, 3.8, 4 row f, 7; the "last updated" date to the day this ships, EN and DE the same day; the `DOCUMENTS` date in `facts.ts` follows, as `facts.privacy.test.ts` checks)
- Modify: `docs/system-map.md`, `src/data/systemMap.ts`, `src/data/systemMap.test.ts` (counts)
- Modify: `.github/pull_request_template.md`

**Content:**
- `VISIBILITY_MATRIX` row `object: "Run of show share links"`, every note at most 110 characters (`factsDensity.test.ts`), with a source comment citing the policy in `20261215132624_run_of_show_schema.sql` and the two functions:
  - admin: value "Create and revoke", tone `gated`, note "Only if run of show is on. Anyone with the link reads the sheet without artist names until it ends."
  - producer: value "With right", tone `gated`, note 'Only if run of show is on, with the "Edit run of show" right. Same link rules as admins.'
  - artist: value "No access", tone `none`, note "Artists do not see share links. The public link never shows artist names."
- `RETENTION` row: item "Public link rate limit", period "Up to 2 hours", basis "Applied by the database: a keyed hash of the visitor's IP address, never the address itself, deleted by an hourly job once its one-minute window is an hour old." Matching bullet in section 7 EN and DE (the parity tests count and compare them).
- Privacy policy 3.6: one sentence that opening a public run of show link stores a keyed hash of the IP address for at most two hours to limit abuse. Row f's purpose becomes "Hosting infrastructure logs and rate limiting of public links." 3.8: one sentence that an admin or production team member can create a read-only link to a sheet; anyone with the link sees the show, date, venue, session times, columns and rows until the link expires or is revoked, never which artists are linked. DE in the same meaning, Du is not used in legal text (keep the policy's existing register).
- `FACTS_LAST_REVIEWED` to the ship date.
- System map: §3 producer/admin buttons ("Share" in the cockpit tab and editor: `run-of-show-ops`), §3 public ("`/run-of-show/share/:token`: `run-of-show-view`"), §4 rows for both functions (trigger, guard, writes, side effects), §2 the `prune-public-link-throttle` clock (direct SQL, invisible to `cron-health-watcher` like `sample-seat-cleanup`), and the function count in the §4 heading. `systemMap.ts`: two `fn` nodes, one `cron` node, edges to the share link and throttle tables (add `db` nodes only if the map's db list covers comparable tables; check), counts in the test.
- PR template: a checklist line "Run of show public link: no new snapshot field, download or artist names unless share link tokens are hashed first (spec, Public share function), or N/A".

- [ ] **Step 1: Write the facts and policy changes** and run `npx vitest run src/lib/trust src/data/systemMap.test.ts` first to see which guards fail, then fix until green (the tests are the spec for parity and density).
- [ ] **Step 2: Run** `npm run sync:mirrors` and `npm run sync:mirrors:check`; commit the regenerated `public/trust.json`.
- [ ] **Step 3: Update the system map and PR template; run** `npx vitest run src/data/systemMap.test.ts src/lib/trust src/i18n`.
- [ ] **Step 4: Commit** `disclose run of show share links in trust center and policy`.

### Task 8: End-to-end, verification and PR

**Model:** sonnet.

**Files:** `e2e/run-of-show.spec.ts`, `docs/superpowers/specs/2026-12-15-run-of-show-design.md` (record decisions 1 to 11 under Public share function and fix the snapshot description to match)

- [ ] **Step 1: Extend the e2e spec** with a third `describe` that seeds its own show date and sheet through the admin client (two rows, one row linked to a booked artist, one hidden column with a cell value), enables `run_of_show` for the bootstrap org and disables it again in `afterAll` (as the existing describes do). As admin: open the editor, Share, Create link, read the URL from the dialog's `Token` (the `demo-mode.spec.ts` test 9 pattern). In a fresh browser context with no session: open it, see both titles, see neither the artist's name nor the hidden column's value. Back as admin: Revoke. In the anonymous context: reload and see the revoked state. `afterAll` deletes the seeded links, rows, sheet and date and checks each delete for errors.
- [ ] **Step 2: Run** `npm run verify:fast`. Run the e2e spec if the local stack is available (`npm run local:up`, functions served); otherwise say so (CI runs it). Also run every pgTAP file touched in Task 1 and both Deno suites once more, then `git checkout deno.lock`.
- [ ] **Step 3: Update the spec** with the decisions, then push and open the PR. The description lists the decisions for the owner, the Trust Center and privacy changes (asks the owner to read the legal wording), "No mini: lands with PR 8 (module is dark).", "No help center impact: help lands with PR 8 (module is dark).", "No changelog: lands with PR 8 (module is dark).", and the post-merge check: `curl -i` the view function with a live token twice and confirm the gateway passes `ETag` and `Cache-Control` through (if it strips them, the page still works, just without the 304 saving).
