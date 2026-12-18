# Sport sample workspaces (PR 2 of the Sports workspace type): plan

**Date:** 2026-12-18 · **Status:** approved with changes by the owner, 2026-12-18
**Spec:** `docs/superpowers/specs/2026-12-18-sport-workspace-type-design.md` (section "PR 2")
**Builds on:** `docs/superpowers/specs/2026-12-03-shared-sample-workspace-design.md`
**Branch:** `claude/sport-samples`, cut from `claude/sport-org-type-docs-7edcf8` (PR #445 is not
merged yet). Rebase onto `main` once #445 merges; the PR targets `main`.

## Goal

Two more shared read-only sample workspaces, **sport × en** and **sport × de**, next to the four
that exist (production/staffing × en/de). A sport org's admin opens "See a finished example" on
Get running and lands in a believable basketball season in their language, in sport words.

## What exists and what it means for this PR (findings)

1. **The sample entry is already kind-generic.** `SampleEntryCard` asks
   `sample_available(kind, lang)` and `open_sample` picks the sample by the visitor org's
   `org_kind`. In PR 1 the card is "hidden" for sport only because no sport sample exists, so
   `sample_available('sport', …)` is false. Un-hiding = the two sport samples existing. No
   app code change is needed; a unit test pins that a sport org asks for `p_kind: 'sport'`.
2. **Nightly reseed picks new orgs up by itself.** `sample-ops` provisions every pair in
   `SAMPLE_PAIRS` that is missing, then `reseed_sample_orgs` seeds every sample whose
   `seeded_on` is not today. Adding the two pairs is enough; `sample_seed_version()` stays 1
   (the four existing samples do not change, so no forced reseed of them).
3. **The German roster trigger (`sport_starter_roster_de`) cannot misfire on a sample.**
   It fires only when an `org_language` row is written, and it renames only a cast named
   exactly "Main roster" with description "Default roster". Sample orgs never get the
   starter catalog (`provision_sample_org` does not call `seed_org_starter_catalog`) and the
   seed never writes `org_language`. The German sport seed names its roster "Stammkader"
   directly. A pgTAP test proves both edges: writing `org_language = 'de'` on the German
   sport sample under the write switch leaves the rosters unchanged, and without the switch
   the read-only guard refuses the write (so the trigger is never reached).
4. **Sport has no automatic "Everyone" team** (that trigger is staffing-only), so the seed
   creates its rosters and roster members itself, like the theatre seed does.
5. **Run of show:** the production samples deliberately have none (decided 2026-12-15).
   The sport spec asks for a game day rundown per game, so the sport seed writes one per
   game itself (it cannot reuse `seed_demo_run_of_show`, which refuses non-demo orgs and has
   theatre rows). See question 3.

## Sample content (owner: "make it US-focused", 2026-12-18)

The owner expects to demo sport mostly to US customers, so the **English sample is an American
club** with US settings. The German sample keeps a German club, so a German visitor sees
something that fits. The two share the structure (roles, slots, story mix, rundown) and
differ only in the names and settings in this table.

| Thing | English sample (US) | German sample |
|---|---|---|
| Org (workspace name) | Riverside Falcons Basketball | Elbe Falcons Basketball |
| City / arena (venue) | Columbus / Riverside Arena | Hamburg / Hafenarena |
| Workspace time zone | America/New_York | Europe/Berlin |
| Date and clock format (`org_date_format`) | month first, 12 hour | day first, 24 hour (default) |
| Currency, fees | USD, 250 per game | EUR, 220 per game |
| Letterhead | Riverside Falcons Basketball LLC, 200 Riverside Plaza, Columbus, OH 43215 (fictional) | Elbe Falcons Basketball GmbH, Hamburg, HRB 90212 (fictional) |
| Season (`sub_program`) | 2026/27 | 2026/27 |
| Events (`program`), games | Regular season game (12), Theme night (6), Rivalry night (3), Family day (3) = 24 | Ligaspiel, Mottoabend, Derbyabend, Familientag |
| Tip off times | 7:00 PM, 7:30 PM, 1:00 PM (Family day) | 19:00, 19:30, 15:00 |
| Roles (skills) | Anthem singer, Half time act, MC, DJ, Mascot, Dance team (the starter roles) | Hymnengesang, Halbzeitshow, MC, DJ, Maskottchen, Tanzteam (owner, 2026-12-18; slots use the same names) |
| Rosters (casts) | Main roster (first choice), Guest roster (second choice) | Stammkader, Gastkader |
| Contractors | 16 synthetic US names, `@example.com` | 16 synthetic German names, `@example.com` |
| Sample person (contractor view) | Maya Brooks, Anthem singer | Lina Berg, Hymnengesang |
| Contracts | 3 issued, unlinked, no PDFs | same |

The sample's day is the reseed's Berlin date, as for the other samples (the 03:41 UTC run
is still the previous evening in New York, so the New York date would put the US sample a
day behind; review on #446). Clock times, offer deadlines and the 17:00 lapse use the
sample's own zone, so they read as Eastern time in the US sample.
A German sport org whose app runs in English gets the US sample (existing fallback rule).

Slots per game (3 main + 1 standby, as in the other samples):

| Event | Main | Standby |
|---|---|---|
| Regular season game | Anthem singer, MC, Dance team | MC |
| Theme night | Anthem singer, Half time act, DJ | Anthem singer |
| Rivalry night | Anthem singer, Half time act, Mascot | Half time act |
| Family day | Mascot, MC, Dance team | Mascot |

Story mix, same counts as the other samples so Today looks alike: 16 games fully booked,
8 with offers out, 2 of those with an offer that lapses at 17:00 Berlin the day after
tomorrow, the sample person's two open offers, one cancelled row for history, three contractors with one
"can't make it" day each. Dates derive from today (Berlin), as in the other seeds.

Game day rundown per game (columns PA, Lights, Videoboard / PA, Licht, Videowand):

| Section | Rows (EN) | Rows (DE) | Linked contractors |
|---|---|---|---|
| Pregame | Doors open, warm up music · National anthem | Einlass, Warm-up-Musik · Hymne | anthem: the booked Anthem singer |
| Intros | Starting lineups · Mascot entrance | Vorstellung der Teams · Auftritt Maskottchen | lineups: MC; mascot row: none when no Mascot is booked |
| Game | Tip off · Note: timeout cues on the videoboard · Halftime show · Final buzzer, thank you | Sprungball · Hinweis: Auszeiten auf der Videowand · Halbzeitshow · Schlusssirene, Dank | half time: everyone confirmed |

Rows link only confirmed bookings, so no seeded row starts with a "No longer booked" warning.
Copy passes the existing gates: no dashes, no exclamation marks, German Du-form (there is no
"you" in these rows).

## Tasks (test-first)

### 1. pgTAP first (`supabase/tests/seed_sport_sample.test.sql`, new; extend the others)
Write the failing tests before the migration:
- `organizations_sample_kind_check` accepts `sport`; `provision_sample_org('sport', …)` works
  and names the org and sample person per language (table above), with the US sample on
  America/New_York and month first, 12 hour format.
- `reseed_sample_org` on a sport sample, en and de: 24 games, 16 fully booked, 8 with tier 1,
  2 lapsing offers due 17:00 local day after tomorrow, the sample person linked to the sample login with
  2 open offers and 1 confirmed game, every booking's contractor holds a role the game's
  slots need, 3 issued contracts, 6 roles, 2 rosters with the language's names, a rundown on
  every game, every rundown artist link is a confirmed booking, no `@` address outside
  `@example.com`, no "Everyone" team.
- Reseeding twice gives the same counts (wipe is complete; roles are reused, not duplicated).
- German sport sample: rosters are Stammkader and Gastkader; the `org_language` edge from
  finding 3.
- `sample_readonly_guard.test.sql`: a write to the sport sample is refused like the others.
- `sample_provision.test.sql` / `sample_reseed.test.sql`: cover the sport kind where they
  list kinds.

### 2. Migration `20261219120000_sport_samples.sql`
- Widen `organizations_sample_kind_check` to `('production','staffing','sport')`.
- `provision_sample_org`: accept `sport`; org name, sample person and time zone per language
  as above (rest verbatim).
- New `seed_sport_sample(p_org, p_lang)`, modelled on `seed_staffing_sample`: refuses unless
  the org is a sport sample and the write switch is on; explicit rosters and eligibility;
  named slots with required roles; bookings drawn only from contractors with a needed role;
  rundown per game; hire-order settings; `org_date_format` for the US sample. Service role only (revoke from public, anon,
  authenticated; grant service_role, per the definer-RPC rule).
- `reseed_sample_org`: one new branch `when 'sport' then seed_sport_sample(...)`, rest verbatim.
- No change to `wipe_demo_org` (it already removes everything the seed writes: rundowns go
  with the games through the bulk-delete cascade; roles survive and are reused by name).

### 3. Edge (`supabase/functions/_shared/sample.ts`, `sample-ops`)
- `SampleKind` gains `"sport"`; `SAMPLE_PAIRS` gains sport/en and sport/de.
- `sample-ops/index.test.ts` first: six pairs provisioned, sport/de gets `language_packages`,
  sport/en does not, synthetic logins `sample-sport-en@example.com` / `sample-sport-de@…`.
- Doc comments that say "four samples" become "six".

### 4. App
- `SampleEntryCard.test.tsx`: a sport org asks `sample_available` with `p_kind: 'sport'` and
  shows the card when it is true. No component change expected.
- Check the sample banner and "Back to my workspace" copy under sport (vocabulary variables
  already; confirm nothing reads "show" or "artist").

### 5. e2e (`e2e/sample-workspace.spec.ts`)
- New case: set the test org to `sport`, open the sample, land in Riverside Falcons Basketball,
  sidebar reads Games & Bookings / Seasons / Contractors, a game page shows the rundown,
  leave and return. A German variant only if the existing spec already has a German pass.

### 6. Docs and system map
- `docs/system-map.md` + `src/data/systemMap.ts`: the sample-reseed node now covers six
  samples and names `seed_sport_sample`.
- `CLAUDE.md` (Sample workspace bullet) and the shared-sample spec: "four" becomes "six".
- Help: check the sample Help item; if it names the workspace types, add sport (EN + DE).
- No changelog entry and no version bump (ships in 2.0.0).

### 7. Verify
- `npm run verify:fast`, then the pgTAP suite and the sample e2e against the local stack.
- Local stack: run `sample-ops` reseed (cron secret) so both sport samples exist, open each
  from a sport org in the app (EN and DE), screenshot Today, the calendar, a game page with
  its rundown, and the contractor view.
- Never touch the production database; the merge applies the migration.

## Owner answers (2026-12-18)

- Content: US-focused (above). Taken as the go-ahead to build; the other two proposals
  (German event names translated, a rundown on every game) stand as suggested.
