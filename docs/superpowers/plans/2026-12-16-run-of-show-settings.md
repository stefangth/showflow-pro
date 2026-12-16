# Run of show: Settings tab (plan 9)

Approved 2026-12-16 by Stefan ("yes build it") from the mockup canvas
https://claude.ai/artifact/8VBkLTf5JQiX9pxNe4Gjd9. Adds **Settings > Modules > Run of show**
next to Booking engine and Hire orders, with the same On/Off badge and an off state.

Five cards, each saving on its own (the Hire orders tab idiom), plus a rail with
"About this tab" and the change history (`useSettingsAudit`).

| Card | Setting key (`app_settings`) | Value | Who may write |
|---|---|---|---|
| Starting columns | `run_of_show_columns` | jsonb array, same shape as `run_of_show_sheets.columns`, 0 to 12 entries | admin, or producer with `producer_can_edit_run_of_show` |
| New rows | `run_of_show_defaults` | `{"item_seconds": 0..86400, "share_expiry": "day_after" \| "week_after" \| "show_day"}` | same |
| Share links | `run_of_show_share_links` | jsonb boolean, default true | admin only |
| Artists | `run_of_show_artist_access` | jsonb boolean, default true | admin only |
| Who can edit | none, shows `producer_can_edit_run_of_show` and links to Roles & rights | | |

`share_expiry` sits in `run_of_show_defaults` because it is a default an editor can still
override in the share dialog; the two switches are org policy, so admin only (unmapped in
`app_setting_capability`, which keeps them admin only by the existing fail-safe).

## Behaviour

- **Starting columns** apply to sheets created after the change. `ensure_run_of_show_sheet`
  reads the effective `run_of_show_columns` (org row, else platform default) and uses it when
  it is a valid array (`run_of_show_columns_valid`, at most 12); otherwise today's localized
  defaults (Audio/Light/Video/Notes, DE Ton/Licht/Video/Notizen). An empty array is allowed
  and means "no department columns". Copying from an earlier date still copies that sheet's
  columns. Labels are stored as typed, so they do not follow the language.
- **Item length** is the `durationSeconds` a new item row (and a row switched to an item) gets
  in the editor. Client only; replaces `RUN_OF_SHOW_LIMITS.defaultItemSeconds` at the call
  sites (the constant stays as the fallback).
- **Links end** default: `day_after` (today's rule), `week_after` (show date + 7),
  `show_day` (the show date). A day already past becomes tomorrow; for `day_after` and
  `week_after` a day equal to today also becomes tomorrow (today's rule kept exactly). Capped
  at today + 90. The same rule runs in the share dialog (`defaultShareExpiryDay`) and in
  `run-of-show-ops` when `expires_on` is omitted.
- **Share links off**: `run-of-show-ops link_create` answers `403 share_links_disabled`;
  turning the org setting to false revokes every live link of the org in the same
  transaction (AFTER trigger on `app_settings`); `run-of-show-view` also answers like a
  revoked link when the effective setting is false (covers a platform default). The share
  button in the editor and date tab is replaced by a short "Share links are off in Settings"
  hint.
- **Turn off all links** (button, shown while sharing is on and at least one link is live):
  RPC `revoke_run_of_show_share_links(p_org) returns int`, SECURITY DEFINER, refuses
  (`42501 run_of_show_forbidden`) unless `can_edit_run_of_show(p_org)`. Live count is a plain
  RLS select (`count: exact, head: true`) on `run_of_show_share_links` where `revoked_at is
  null and expires_at > now()`.
- **Artists off**: the three "Booked artists read ..." SELECT policies and
  `run_of_show_artist_names` add `public.run_of_show_artists_allowed(org_id)`. In the app the
  dashboard "Up next" card, the Availability "Run of show" link and the date sheet tab are
  hidden for artists when it is off (they would be empty anyway; this avoids an empty tab).
- **Validation**: BEFORE INSERT OR UPDATE trigger on `app_settings` for the four keys, raising
  `22023 run_of_show_setting_invalid` on a bad shape. `run_of_show_columns` also needs every
  label non-blank after trim.
- **Off state** (module not entitled): an explainer card (what the module does, "Ask your
  ShowFlow administrator to switch it on"), and for a super-admin a link to the Platform
  console (`ROUTES.PLATFORM`).
- **Read only**: a producer without `producer_can_edit_run_of_show` sees the first two cards
  read only; a producer sees the two switches read only with a line "Only admins can change
  this."

## Migration `20261216014500_run_of_show_settings.sql`

1. `run_of_show_artists_allowed(p_org uuid) returns boolean` (stable, security definer):
   `coalesce(public.get_org_setting(p_org, 'run_of_show_artist_access') <> 'false'::jsonb, true)`.
   Same helper shape `run_of_show_share_links_allowed(p_org)`.
2. Guard trigger function + trigger (name sorts before `log_app_settings_change`? it is BEFORE,
   so order vs the AFTER audit trigger does not matter).
3. AFTER INSERT OR UPDATE trigger: key `run_of_show_share_links`, `org_id is not null`,
   new value `false` (and old value not `false`): revoke live links of `org_id`.
4. `app_setting_capability`: redefine from the latest version (20260813222522), adding
   `run_of_show_columns`, `run_of_show_defaults` → `producer_can_edit_run_of_show`.
5. `ensure_run_of_show_sheet`: redefine from 20261215154053 with the setting lookup.
6. Drop and recreate the three artist SELECT policies and `run_of_show_artist_names` with the
   extra predicate.
7. `revoke_run_of_show_share_links(p_org)`; revoke from public, anon; grant authenticated,
   service_role.

pgTAP (`supabase/tests/run_of_show_settings.test.sql`): guard accepts good and refuses bad
values for each key; producer with the capability can write columns/defaults but not the two
switches; artist read on sheets/rows/row artists and `run_of_show_artist_names` returns zero
rows when access is off and rows when on; switching share links off revokes live links of that
org only; `revoke_run_of_show_share_links` returns the count, refuses an artist and another
org's admin; `ensure_run_of_show_sheet` uses the setting and falls back when absent.

## Edge

- `run-of-show-ops`: after the entitlement gate in `link_create`, read the effective
  `run_of_show_share_links` and `run_of_show_defaults` with `resolveOrgSetting`
  (`_shared/settings.ts`). Disabled → `403 share_links_disabled`. Default expiry uses the
  option. `expiry.ts` gains the option parameter (default `day_after`, current behaviour).
- `run-of-show-view`: after the entitlement check, a disabled effective setting answers
  exactly like a revoked link.
- Deno tests for each branch.

## Frontend

- `src/lib/runOfShow/settings.ts`: keys, types, defaults, `normalize*` parsers (bad stored
  values fall back to defaults), column key generation for new columns (same rule the editor
  uses for added columns). Unit tests.
- `src/lib/runOfShow/publicView.ts` `defaultShareExpiryDay(showDate, now, option = 'day_after')`.
- `src/data/runOfShowSettings.ts` (fetch all four keys in one read, org row wins;
  save one key; live link count; revoke all) + `src/hooks/useRunOfShowSettings.ts`
  (query key `['run-of-show-settings', orgId]`; the revoke-all and save mutations also
  invalidate `['run-of-show']` share-link queries). supabaseFake tests.
- `src/components/settings/runOfShow/` tab, cards, rail, off state; namespace
  `settingsRunOfShow` (EN + DE, Du, no dashes, vocabulary variables), registered like
  `settingsHireOrders`.
- `SettingsPage`: nav item in the Modules group (icon ListOrdered, `moduleState`), TabsContent.
- Consumers: `RunOfShowGrid` item length; `ShareRunOfShowDialog` default option and the
  disabled hint where the share button lives; artist entry points hidden when artist access
  is off.
- Help: one new admin item (A3.26, "Where do I set run of show defaults?"), EN + DE. Trust
  facts: artist visibility row mentions the switch if it states artists always read.
- `public/changelog.md` 2.0.0 block gains one bullet; regenerate `public/changelog.json`.
- Spec `docs/superpowers/specs/2026-12-15-run-of-show-design.md` gains a "Settings tab" section.

## Review notes (2026-12-16)

- Turning an org's own share links switch off revokes live links for good. Links that were
  only hidden by a platform default of false, or that a `link_create` committed in the same
  instant as the switch-off, are not revoked: the view and `link_create` refuse them while the
  effective setting is false, and they work again if it returns to true. Accepted for now.
- The two cards that write `run_of_show_defaults` update the settings cache before the request,
  so the second save builds on the first.
