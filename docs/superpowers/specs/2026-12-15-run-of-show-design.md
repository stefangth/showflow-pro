# Run of show module: design

**Date:** 2026-12-15
**Status:** Approved by the owner on 2026-12-15
**Inspiration:** competitor research on Lasso Rundown (formerly ShoFlo), kept in the project files. We borrow ideas, never its name, branding or UI.

## Intent

Producers run each show night from a running order: what happens, in what order, when, for how long, and what each department (sound, light, video) does at that moment. Today that lives in a spreadsheet outside Showflow. Showflow already knows the date, the venue, the start times and who is confirmed. The run of show module puts the running order next to that data, so the sheet for a night is built from what Showflow already knows and can be shared with crew who have no account.

Our edge over Lasso: their rundown has no link to crew booking. Ours can name the artists confirmed for that night on the rows they appear in.

## Decisions made by the owner

1. The module is called **Run of show**.
2. The existing Demo Mode sales script, which is also called "Run of show" today, gets a new name (see Phase 0).
3. Running orders differ **per venue**.
4. Venue handling uses **approach A** (below): each date has its own sheet, started by copying the last sheet of the same show at the same venue.
5. The public share link shows **no artist names** in the MVP. Adding them later needs a privacy policy change (EN and DE) and a Trust Center entry.
6. The demo sales script is renamed to **"Demo script"**.
7. The sales **demo org** gets ready-made run of show data in the MVP.

## Goals

- One run of show per show date, edited in a spreadsheet-like grid.
- Start times calculated from the date's start time and each row's duration, updated live while editing.
- Planned total compared with the date's planned duration (over or under).
- Rows can name artists booked on that date.
- Start a new sheet by copying from the last date of the same show at the same venue, or any earlier date, or blank.
- Read-only share link that works without login, revocable, with an expiry.
- PDF export that fits the page (a known Lasso complaint), plus CSV.
- Adjustable column widths (the other known Lasso complaint).

## Non-goals for the MVP

- Live show calling (a "current row" pointer that crew devices follow). Phase 2.
- Speaker timers, display view, teleprompter. Phase 3 or never.
- Reusable segments library. Later, if asked for.
- Master sheets per show and venue, and a proper venue list (approach B). Later, if copying proves not enough.
- Per-row permissions or department-only views.
- XLS export (CSV opens in Excel).

## Anti-goals

- A sheet that silently changes because someone edited another date. Each date's sheet is exactly what runs that night.
- A share link that leaks emails, phone numbers, fees or anything beyond what is on the sheet.
- Anything that looks like Lasso's product.
- A second spreadsheet engine with formulas. Timing is the only calculation.

## Approaches considered (venue handling)

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | Each date has its own sheet. An empty sheet offers "Start from" the latest earlier date of the same show at the same venue text. | No schema change to venues. A venue spelled two ways misses the suggestion, but any date can be picked by hand. | **Chosen** |
| B | A venues table, every date linked to one, one master sheet per show and venue, per-date edits on top. | Cleanest long term. Biggest job: touches Airtable sync, needs duplicate merging. | Later, if needed |
| C | Master per show and venue keyed on cleaned venue text, no venue records. | Cheap, but a typo splits one venue into two masters, and master edits change dates unexpectedly. | Rejected |

## What exists today that this builds on

- **Show dates** store `venue` as free text (often from Airtable, sometimes joined like "Tempodrom, Halle 2"), `session_1` to `session_3` as start times (HH:MM), and `duration_minutes`.
- **Show slots** (`show_slots`) name the roles of a show, but **bookings are not assigned to a slot**. So a row cannot say "Role: Lead, played tonight by X" without new data. The MVP links rows to artists directly instead (see Rows and artists).
- **Module gating:** per-org entitlements in `src/lib/entitlements.ts` (`hire_orders` is the closest model: ships dark), its SQL twin `public.is_feature_enabled()`, `ROUTE_FEATURES`, and `ModuleGate`.
- **Login-free links:** `demo_sandbox_links` plus the public `sandbox-view` function are the pattern for the share link.
- **PDF:** `@react-pdf/renderer` is already a dependency (hire orders).
- **Realtime** is enabled on primary tables, with the invalidation map in `src/features/auth/realtimeInvalidations.ts`.
- **Date cockpit** (`ShowDateDetailSheet` and `src/components/shows/date/`) has tabs for cast, offers, contracts, chat and setup.

## Design

### Gating and access

- New entitlement `run_of_show`, `defaultEnabled: false`, mirrored to the edge block via `npm run sync:mirrors`, SQL twin updated by hand.
- Who can do what (my call, as new capabilities in `src/lib/capabilities.ts`):
  - Admin and production team: create, edit, copy, share, export.
  - Artists booked on that date: read-only view in the app.
- "Booked" means a booking with status `soft_booked` or `confirmed` (my call). A `suggested` offer does not count, so expiring offers don't churn the picker or the warning chip.
- Orgs with the `booking_flow` module off still get the sheet, timing, sharing and export. The artist picker is then empty with a short hint, and no artist read access applies (my call: no dependency between the two modules).
- Read and write access are enforced by RLS, not only the UI. Writes follow the existing capability pattern: `has_org_role(admin)` OR (`has_org_role(producer)` AND `is_capability_enabled(org_id, 'producer_can_edit_run_of_show')`). Admins are always allowed and need no capability row; artists get read access through a separate SELECT policy and no capability.
- A booked artist can read the whole sheet of that date: every row, every cell (crew notes included) and the other linked artists. "Booked" is checked through the artist record linked to the signed-in user (`artists.user_id`) in the same org. `soft_booked` counts because the artist has already said yes and needs the running order to prepare; the editor PR checks the EN and DE privacy policy wording against this, not only the Trust Center row. The Trust Center visibility matrix gets this row in the editor PR.
- The editor shows a one-line hint that booked artists can read the sheet, so producers don't type internal notes assuming only crew see them.
- Booked artists can see the names of the other artists linked on the same sheet (they share the stage that night). This is in-app only and does not reach the share link.

### Data model

All tables carry `org_id`, derive it in a BEFORE INSERT trigger from the parent, enable RLS with the uniform org template plus the RESTRICTIVE `org_isolation` policy, attach `zz_sample_readonly_guard`, use `update_updated_at_column()`, and join the realtime publication. Exception (review fix, `20261215150153_run_of_show_review_fixes.sql`): `run_of_show_share_links` is not in the publication, since it holds live tokens and no client subscribes to it.

**`run_of_show_sheets`**: one per show date.
- `id`, `org_id`, `show_date_id` (unique, cascade on delete). A sheet with zero rows is deleted silently with its date.
- A date whose sheet has rows can no longer be hard deleted, enforced by a BEFORE DELETE trigger on `show_dates` as well as in the UI, the same way bookings block it today (`canHardDeleteDate` in `src/lib/catalog.ts` and its tests). Cancelling a date keeps its sheet, and it stays offered as a copy source (my call).
- `columns jsonb`: ordered list of `{ key, label, width, visible }`. Defaults on creation: Audio, Light, Video, Notes. Users add, rename, hide, reorder and resize.
- `copied_from_sheet_id` (nullable, set null on delete), for "copied from 12 Dec" provenance.
- `created_by`, `created_at`, `updated_at`

**`run_of_show_rows`**
- `id`, `org_id`, `sheet_id` (cascade)
- `position` (integer, renumbered on reorder by an RPC so a drag is one round trip)
- `kind`: `item` (has a duration), `section` (a heading, no duration), `note` (a line of text, no duration)
- `title`, `duration_seconds` (null for section and note)
- `cells jsonb`: values keyed by column key
- `created_at`, `updated_at`

**`run_of_show_row_artists`**: which artists appear in a row.
- `row_id`, `artist_id`, `org_id`; unique (`row_id`, `artist_id`); same-org guard.

**`run_of_show_share_links`**: same shape as `demo_sandbox_links` plus `sheet_id`. Writes through an edge function with the service-role client, since RLS has no authenticated write policy.

### Timing

Pure functions in `src/lib/runOfShow/timing.ts`, test-first:
- Start of row n = the anchor start time + the sum of durations of earlier `item` rows.
- The anchor is one of the date's session times. A date with two or three sessions shows a session switch above the grid; the rows and durations are the same, only the clock times shift (my call: one sheet per date, not one per session).
- A date with no session time shows relative times (0:00, 0:05, ...) until one is set.
- Total = sum of item durations, shown against `duration_minutes` as over or under.
- Clock times are display only and never stored, so editing one duration updates everything below at once.

### Rows and artists

- A row can name one or more artists through a picker that lists the artists booked on that date (see Gating and access).
- If a named artist's booking is later cancelled, the row keeps the name with a warning chip ("No longer booked"), so the producer notices and fixes it. Understudy promotion is visible the same way.
- Role-based rows ("Lead" fills in whoever plays the lead tonight) need bookings tied to slots. That is a separate piece of work and is out of scope here.

### Copy from an earlier date

- An empty sheet shows: "Start from [show] at [venue], [date]" for the latest earlier date of the same show whose venue matches after trimming, lowercasing and collapsing spaces, plus "Pick another date" and "Start blank". The sources come from the `run_of_show_copy_sources(p_show_date)` RPC, which returns every other date of the same show in the org whose sheet has at least one row, newest first, with the one suggestion marked. It returns nothing to anyone who cannot edit the target's org.
- Copying is one RPC, `copy_run_of_show(p_show_date, p_source_sheet, p_replace default false)`, in one transaction: columns, rows, cells and artist links. It copies from the same show only, refuses a source in another show or org (`run_of_show_copy_source_not_found`) and the target's own sheet (`run_of_show_copy_same_sheet`), and records `copied_from_sheet_id`. Artist links to artists who are not booked on the target date are kept and flagged, as above. An empty source is never offered, and the RPC refuses one (`run_of_show_copy_source_empty`) so a source emptied after the picker loaded cannot silently clear the target.
- Copy only fills an empty sheet. A non-empty target answers `run_of_show_copy_target_not_empty` unless `p_replace` is true, and the UI then asks to replace. Replacing deletes every row of the target inside the same transaction, after all checks, so a failure leaves the target as it was. The confirm dialog says how many rows go and that it cannot be undone.

Decisions made for this phase (flagged for the owner):

1. **Which dates can be picked:** every other date of the same show in the org whose sheet has at least one row, newest first, including later dates and cancelled dates. The spec said "any earlier date" in one place and "all dates of this show that have a sheet" in another; this reads it as all, because copying from a later, already planned date is useful when dates are planned out of order. The suggestion is still only an earlier date.
2. **"Earlier"** means a strictly earlier calendar date. Two dates of the same show on the same day are offered in the picker but never suggested.
3. **Venue match** is equality of `lower(btrim(regexp_replace(venue, '\s+', ' ', 'g')))`, and an empty or missing venue never matches, so a date without a venue gets no suggestion, only the picker.
4. **Copied artist links** are kept even when the artist is not booked on the target date. The chip text changes from "No longer booked" to "Not booked on this date", because for a copied row the artist was never booked here.
5. **Provenance** ("Copied from" plus the source date) shows to editors only, and only while the source sheet still exists.
6. **Replace** deletes every row of the target first, inside the same transaction, after the confirm dialog.

### Screens

- **Date cockpit tab "Run of show"**: a compact read view of the sheet (time, title, duration, artists), the total against the plan, and buttons to open the editor, share and export.
- **Full-page editor** at a new route (for example `/run-of-show/:showDateId`), because the grid needs the width:
  - Header: show, date, venue, session switch, total vs plan.
  - Grid: drag handle, start time, duration, title, artists, then the department columns. Inline editing, keyboard movement between cells, add row below, row kind switch, delete.
  - Column menu: rename, hide, reorder, add, and drag the column edge to resize.
  - Live updates from other editors through realtime; last write wins **per cell** (my call for the MVP). This only holds because cell and column edits go through small RPCs that change one key in place (`set_run_of_show_cell`, `update_run_of_show_column`) instead of sending the whole `cells` object. Column edits are serialized per sheet (the RPC locks the sheet row), so two people editing different columns at once both keep their change. Artist links on a row are replaced in one RPC (`set_run_of_show_row_artists`) so they never end up half written.
- **Share dialog**: create a link with an expiry day picked on a calendar (default: the day after the show date, or tomorrow if that has passed; today to 90 days ahead), copy it, revoke it with one click, list active links. It warns that anything typed into a cell is visible to everyone with the link, and that a page already open can keep showing it for up to 45 seconds after a revoke.
- **Public view** at `/run-of-show/share/:token` (`ROUTES.RUN_OF_SHOW_SHARE`, public, no login): read-only, phone-friendly, the same visible columns, a "last updated" time, polling every 30 seconds, and the expired, revoked, not found and rate limited states. It follows the visitor's language only when the org has German enabled (`language_packages`), and uses the org's vocabulary.
- Follows `docs/ui-conventions.md`: existing primitives, times and durations as `<Metric>`, no raw values, all copy through `t()` in a new `runOfShow` namespace with vocabulary variables, German in Du-form, no dashes.

### Export

- **PDF**: landscape A4, built with `@react-pdf/renderer`. Columns scale to fit the page width; long cell text wraps. Header with show, date, venue and session; page numbers.
- **CSV**: one row per sheet row with the calculated start time.
- Both are generated in the browser (my call), so there is no new edge function for export.

Decisions made for this phase (flagged for the owner):

1. **Who can export:** editors only (admin, or production team with the edit right), from the editor page header and the date tab, once the sheet has rows. Booked artists read the sheet in the app but get no export, matching "Who can do what" above.
2. **What is exported** is the whole sheet as the editor shows it: the chosen session's clock times (the date tab always uses session 1; times count from the start when the date has no session time), every visible department column (a hidden column never reaches a file), and the linked artist names, which editors already see. The date tab's compact table leaves the department columns out to save room, but its export still includes them, so the file is the same from both places.
3. **CSV format:** UTF-8 with a byte order mark so umlauts open correctly in Excel; comma separated in English and semicolon separated in German, because German spreadsheet apps split on semicolons. Columns: time, length, type, title, artists, then the visible department columns. Every field that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe, so text typed into a cell can never run as a spreadsheet formula (a phone number like "+49 ..." therefore shows the apostrophe in the raw file).
4. **PDF:** A4 landscape with the embedded Geist fonts (no network), the table header repeats on every page, rows are kept on one page unless they hold a lot of text, long unbroken words (links) wrap. Header: module name, show, date, venue, session and start time, total against the plan. Footer: export time and "Page x of y". The renderer is loaded only when someone exports.
5. **File names:** `run-of-show-<date>-<show>[-s<session>].pdf|csv` (German: `ablaufplan-...`), with the session only when the date has more than one.
6. **Share page:** no PDF download for now. It would put a file of the sheet in the hands of anyone with the link, which the share link deliberately does not offer yet (see the hashing checklist item below).

### Demo seed

Built in PR 7 (migration `demo_seed_run_of_show`). Decisions made for this phase (flagged for the owner):

1. **Every date gets a sheet.** `seed_demo_org` calls `seed_demo_run_of_show` after the dates and bookings, so all 24 dates (12 in the small volume) open with ten rows: three sections, six items that add up to the 90 minute plan, and one note, with cue text in the Audio, Light, Video and Notes columns. Titles, cue text and column labels follow the seed language.
2. **Provenance per show, not per venue.** "Start from" only copies within the same show, and the seed rotates each show's four dates over four venues, so no seeded date has an earlier same-show date at its venue. The earliest date of each show is the original and the other three record it as `copied_from_sheet_id`, so "Copied from" shows in the editor. A rep who adds a date for a seeded show still gets the picker (every seeded date has rows), and the suggestion when the venue matches an earlier date.
3. **Artist links only for confirmed bookings.** The three scenes name the main cast confirmed on that date, the finale everyone confirmed (understudies included). Dates with offers only get no links, so no seeded row starts with a warning chip. Artists confirmed later by a cue are not added.
4. **Demo orgs only.** The shared production samples reuse `seed_demo_org` and are skipped (`is_demo and sample_kind is null`), so `sample_seed_version()` stays at 2.
5. **The module is switched on for demo orgs.** `flag_and_seed` now grants `run_of_show` beside `hire_orders`, and the migration grants it to existing demo orgs (their sheets arrive with the next reset). No demo cue for run of show.

### Public share function

`run-of-show-view` edge function, `verify_jwt = false`, with its own `[functions.run-of-show-view]` block in `supabase/config.toml`:
- Tokens are 64 hex characters from two `gen_random_uuid()` values (the `demo_sandbox_links` idiom, 244 random bits from the CSPRNG), looked up by unique index equality only. The token is stored as is, like `demo_sandbox_links`, so the share dialog can copy an existing link again; revoking or expiring a link is the protection (my call). Hashing becomes a hard checklist item in the share-links PR template before the link ever gains more than a read-only view, a download, or artist names. The anon role has no path to read `run_of_show_share_links`: no anon policy, and the view function reads it with the service role.
- Turning the entitlement off makes every link answer like a revoked one; a test covers it.
- The share dialog warns that anything typed into the sheet, including names or phone numbers in a cell, is visible to everyone with the link. The Trust Center gets a line for run of show share links in the same PR as the link feature, so the link never ships without it.
- Responses carry `Cache-Control: private, max-age=15` and an `ETag` built from the sheet's `updated_at` (bumped on every row, artist-link and column change, deletes included) together with the show date's and the show's `updated_at`, so a moved session time or a corrected venue also changes it. Token lookup, the revoked and expired checks and the entitlement check all run before the 304 shortcut, so a revoked link never answers 304. Tests: deleting a row, and changing a session time, each produce a new ETag.
- The Trust Center row says plainly that the in-app view shows linked artist names to booked artists, while the public link does not.
- Link creation is refused for sample orgs at the edge (`403 sample_read_only`), on top of the table guard.
- Resolves the token (404 `not_found`, 410 `revoked` or `expired`). A suspended org answers like a revoked link (410 `revoked`).
- Checks the `run_of_show` entitlement for the org.
- Returns a curated snapshot: show name, date, venue, session times, visible columns and rows (cells of visible columns only), the sheet's last update time, the org kind and whether German is allowed. No artist names (owner decision), and no emails, phones, fees, booking statuses or ids at all (rows are keyed by position). A hidden column's cells never leave the server.
- It is a `GET` with the token in the query string (`run-of-show-view?token=...`), so the browser honours `Cache-Control` and revalidates with `If-None-Match`; polling costs a `304`. The function also answers a client-sent `If-None-Match` itself if a gateway strips caching.
- Throttle: 120 requests per IP per minute (fixed window, `429 rate_limited` with `Retry-After: 60`). The IP is read from `cf-connecting-ip`, then `x-real-ip`, then the leftmost `x-forwarded-for` entry, and bucketed by an HMAC keyed from the service role key, so the IP is never stored. The throttle fails open when its RPC errors, because it protects availability and is not an access check. The hourly `prune-public-link-throttle` job deletes buckets whose window began over 30 minutes ago, so a row lives at most about 90 minutes. The privacy policy and Trust Center retention table name this.
- Revoke lag: a revoked link refuses new visitors at once. A page that is already open can keep showing it for up to about 45 seconds (30 second poll plus 15 second browser cache), and the share dialog says so.
- The page polls every 30 seconds (my call), so crew see edits without realtime access.
- Expiry: the dialog picks a calendar day; the link ends at the end of that day in Europe/Berlin, computed at the edge. Allowed days run from today to 90 days ahead; anything else is `400 invalid_expiry`. At most 10 active (unrevoked, unexpired) links per sheet; the eleventh is `409 too_many_links`.
- Link tokens are public bearer credentials in the URL, so the PostHog `before_send` hook and pageview capture redact the token in `/run-of-show/share/:token` and `/sandbox/:token` before anything is sent.
- `link_create` and `link_revoke` live in a small `run-of-show-ops` function guarded by `requireOrgRole(org_id, ['admin','producer'])`, `requireFeature`, and, for a producer, `requireCapability` (`_shared/capabilities.ts`) on `producer_can_edit_run_of_show`, because the service-role client skips RLS. Deno tests cover a producer with the capability off getting 403 on both actions.
- SELECT on `run_of_show_share_links` (which holds the live tokens) follows the same rule: admin, or producer with the capability.

### Settings tab

Added 2026-12-16 (plan `docs/superpowers/plans/2026-12-16-run-of-show-settings.md`). **Settings > Modules > Run of show** sits next to Booking engine and the hire-orders tab, with the same On/Off badge (`useFeature('run_of_show')`), for admins and the Production Team. It is `RunOfShowSettingsTab` in `src/components/settings/runOfShow/`, copy in the `settingsRunOfShow` namespace, deep link `/settings?tab=run-of-show`.

- Five cards, each saving on its own (the hire-orders tab idiom), and a rail with "About this tab" and the change history of the four keys (`useSettingsAudit`).
- **Starting columns** (`run_of_show_columns`, jsonb array, 0 to 12, every label non-blank): drag handle (arrow keys move too), rename, Shown/Hidden, remove, Add column with an "n of 12" counter. New keys follow the editor's rule (`col_` plus eight random characters). Until an org saves a list, the card shows the standard columns in the current language, which is what `ensure_run_of_show_sheet` creates. The setting applies to sheets created afterwards; copying from an earlier date still copies that sheet's columns. Labels are stored as typed.
- **New rows** (`run_of_show_defaults.item_seconds`): the length a new item row, or a row switched to an item, gets in the editor (`RunOfShowGrid`'s `defaultItemSeconds`; `RUN_OF_SHOW_LIMITS.defaultItemSeconds` stays the fallback).
- **Share links**: the org switch (`run_of_show_share_links`, admin only, confirm before off). Off revokes every live link in the same transaction, `run-of-show-ops link_create` answers `403 share_links_disabled` (mapped to `errors.shareLinksDisabled`), `run-of-show-view` answers like a revoked link, and the editor and date tab show "Share links are off in Settings" where the Share button was. "Links end" (`run_of_show_defaults.share_expiry`: `day_after`, `week_after`, `show_day`) is the share dialog's default day, computed by `defaultShareExpiryDay` with the same rule as the edge. While sharing is on, the card shows the live link count and "Turn off all links" (`revoke_run_of_show_share_links`).
- **Artists** (`run_of_show_artist_access`, admin only): off removes the booked-artist read at RLS, and the app hides the dashboard "Up next" card, the Availability link and the date sheet tab for artists (`useMyRunOfShowDates`, `useRunOfShowAccess`). The editor note then says booked artists cannot read the sheet.
- **Who can edit**: read-only summary (admins always, the Production Team by `producer_can_edit_run_of_show`, booked artists by the switch) with a link to Roles and rights for admins.
- Read only: a producer without the edit right sees the first cards read only; any producer sees the two switches read only with "Only admins can change this."
- Off state (module not entitled): an explainer card and, for a super-admin, a link to the Platform console.

## Phases

**Phase 0: rename the demo sales script.** Its own small PR first, so "Run of show" is free. New name: "Demo script" (`DemoScriptRail`, `DemoScriptPage`, route `/demo/script`, with a redirect from `/demo/run-of-show` so open pop-out windows don't break). Covers components, tests, e2e and docs. A search on 2026-12-15 found no i18n or help strings that say "Run of show"; the plan re-runs it.

**Phase 1: MVP**, split into PRs that each ship dark behind the entitlement:
1. Entitlement, capabilities, tables, RLS, sample guard, pgTAP tests.
2. Timing library and data-access layer with tests.
3. Editor page and cockpit tab (grid, rows, columns, artists).
4. Copy from an earlier date.
5. Share links: ops and view functions, public page.
6. PDF and CSV export.
7. Demo data: `seed_demo_org` seeds a run of show for every seeded date (copied from one per venue, so "Start from" has something to offer), in both seed languages, with `e2e/demo-mode.spec.ts` updated. Sample workspaces are not seeded in the MVP (my reading of the owner's answer).
8. Page mini, help center entries, Trust Center facts (a new public link type), changelog, version bump.

**Phase 2: live show calling.** A "current row" pointer set by the show caller, broadcast over realtime, followed by crew screens and the share page, with live over or under time against the plan.

**Phase 3, only if customers ask:** speaker timers and display view, teleprompter, reusable segments, venue records with master sheets (approach B), role-based rows tied to slots.

## Left to the builder

- Grid implementation: native drag (as `ProductionsPage` does) or a small library. No grid or dnd library is in the dependencies today.
- Concurrent editing beyond last write wins per cell, if it proves to be a problem in testing.
- Whether the share page should also offer the PDF download. Decided in PR 6: not for now.
- Exact limits are fixed in PR 1 as table checks, because they also bound the public payload: at most 300 rows per sheet, 12 columns, 2,000 characters per cell, 200 per title (my call).
- Whether to add a demo cue for run of show (for example "a producer shortens the opening"); not required by the owner.
