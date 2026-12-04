# Shared sample workspace per workspace type: design

**Date:** 2026-12-03 · **Status:** approved by the owner, 2026-12-03
**Surface:** `/get-running` entry card, then the real app inside a sample org
**Audience:** org admins and production team members of a new workspace

## Intent

A new workspace is empty, and an empty app does not show what "running" looks like. The owner
wants a new admin to be able to open a **finished example that matches their workspace type**
(a theatre season for `production`, an event-staffing agency for `staffing`) and click around
the **real app screens**, before or while entering their own data. This is step 4 of the
onboarding effort that started with the quick start (spec
`2026-12-02-quick-start-per-workspace-type-design.md`) and the funnel
(`2026-12-02-onboarding-funnel-by-workspace-type-design.md`).

The owner cares about infrastructure load: no reseed on every open, and no per-user copies.

## Goals

- From Get running, an admin or production team member opens a sample of their own workspace
  type, in their language, and sees the real screens (Today, calendar, Shows & Bookings, the
  date page, People, contracts) filled with believable data.
- The visitor can switch between an **admin view** and an **artist view** (what one sample
  person sees: their offers, dates and "can't make it" days).
- The sample always looks current ("next Friday" is next Friday) without per-open work.
- Leaving the sample returns the visitor to their own workspace with nothing left behind.

## Non-goals

- No per-user copy of the sample ("make your own copy" is a later step, only if the funnel
  shows demand).
- No access for people without an account (prospects keep using the sales demo and its
  `/sandbox/:token` leave-behind link).
- No change to the sales demo: its seed, cues, demo bar and sandbox links stay as they are.
- No guided tour or step-by-step coach marks inside the sample.

## Anti-goals

- **A visitor must never change the sample.** One visitor's edit would be every visitor's
  data until the next reseed. Enforced in the database, not only by hidden buttons.
- **A visitor must never see another real organisation's data**, and the sample must never
  contain personal data (synthetic names, `@example.com` addresses only).
- **No email, push or in-app notification may ever leave a sample org.**
- **The sample must not show sales-demo chrome** (demo bar, scene picker, outbox, cues).
- **A visitor's own workspace list must not keep the sample** after they leave.

## Approaches considered

1. **Richer summary page** (extend the `/sandbox/:token` snapshot viewer). Safe and quick,
   but not the real product. Rejected by the owner in favour of 3.
2. **One sample copy per visitor.** Real screens and fully clickable, but the cost grows with
   every visitor (seeding, storage, freshness). Rejected for load; may return later as
   "make your own copy".
3. **One shared, read-only sample org per type and language, shown through the real screens.**
   **Chosen.** The screens already exist; the work is a way in, a database-level write guard,
   one banner, and a nightly reseed of a fixed number of orgs.

Freshness: with only four shared orgs, a **full nightly reseed** is cheap and simpler than a
job that shifts dates forward (the seed derives about ten timestamps from "today": offer
deadlines, expiries, asked-at times, contract dates; a shift job would have to keep all of
them consistent). This replaces the date-shift idea discussed earlier.

## Design

### Sample orgs

- **Four orgs:** `production` × {en, de} and `staffing` × {en, de}. Created once by a
  migration or a one-off super-admin action (builder's call), never by visitors.
- A new flag, **`organizations.sample_kind`** (null for every normal org; otherwise the org
  kind it demonstrates) plus **`sample_lang`** (`en` | `de`). Not `is_demo`: that flag pulls
  in the sales-demo UI and its RPC permissions.
- All modules on (`booking_flow`, `hire_orders`), regardless of the visitor's own entitlements,
  so the visitor sees what the product can do. `language_packages` on for the German samples.
- The org name is the sample's story name (e.g. "Crew & Co Event Staffing"), shown with a
  "Sample" pill wherever the org name appears.

### Content

- **Production:** the existing demo seed (`seed_demo_org`, full volume) unchanged in content,
  run with the sample's language. No acting rep is linked (there is no `p_actor`).
- **Staffing (new content, owner-approved):** agency "Crew & Co Event Staffing" in Berlin,
  Hamburg and Munich. Clients and events: Messe Berlin (four-day trade fair), Autohaus Nord
  (car launch), Stadtwerke (summer party), Kongresshaus (medical congress). Roles (skills):
  Host, Bar staff, Promoter, Cloakroom. 16 staff with mixed roles, a few with "can't make it"
  days. About 24 shifts with the same story mix as the theatre seed: most fully staffed, some
  waiting on answers, two lapsed asks, so Today shows done-for-you, waiting-on-you and at-risk
  items. A few issued contracts. Names read the same in both languages; the few sentences
  (chat message, blocked-date reason, cancel reason, contract terms) follow the sample's
  language, like the demo seed.
- **Sample person (artist view):** one fixed artist per sample with two open offers and one
  confirmed date (staffing: a Host). This artist needs an identity the artist screens can
  resolve (see Artist view).
- Uses the Everyone team for staffing exactly as a real staffing org would after the quick
  start, so the sample and the quick start teach the same model.

### Freshness

- A **nightly job** (pg_cron, early morning Europe/Berlin) reseeds all four orgs: wipe the
  org's data, run the seed for its kind and language, stamp `seeded_on = today`. Wipe and seed
  run **in one transaction per org**, so a visitor sees the old sample until the new one
  commits and never an empty org (designer's call).
- The production content comes from the demo seed, but `seed_demo_org` carries demo-only
  parts (acting rep, `demo_state`, cue targets, `is_demo` checks). Builder's call whether to
  split it into a shared core plus demo and sample wrappers, or parameterise it; the demo's
  behaviour must stay byte-identical either way (its e2e spec guards that).
- On read, nothing is computed. If a reseed failed, the sample shows yesterday's data, which
  is acceptable; the job reports through the existing cron health capture.
- A **seed version** constant lets a deploy force an immediate reseed when the content changes.

### Getting in and out

- **Entry:** a card on `/get-running`, "See a finished example", for admins and production
  team members (not artists), shown whatever the board's state. It opens the sample matching
  the viewer's `org_kind` and app language.
- **Opening** calls a server action that grants the visitor a **sample viewer membership** on
  that org and switches the active org to it, landing on Today.
- **Viewer access (revised 2026-12-03, owner-approved):** a visitor gets an ordinary
  **`admin` membership** in the sample, marked as a sample seat (`org_memberships.sample_until`,
  one day ahead). Every existing read rule, right and module check then works unchanged, and
  the admin view is the real admin view. This is safe only because of the write guard below,
  which refuses every change to a sample org whoever asks; it replaces the earlier idea of a
  new read-only kind of access, which would have needed edits to 70+ read rules and still
  would not have stopped `SECURITY DEFINER` functions or service-key writes.
- **One sample at a time (designer's call):** opening a sample replaces any viewer
  membership the user already holds, so a user never holds more than one. The action is
  available only to admins and production team members of a real (non-sample) org.
- **Leaving:** "Back to my workspace" in the banner removes the viewer membership and switches
  back to the visitor's previous org, stored client-side (localStorage) when the sample was
  opened, falling back to the user's first real org. Another tab still inside the sample
  then sees its reads come back empty and shows a calm "You left the sample" state with a
  link back, never an error screen (designer's call). The sample never counts as the
  visitor's only org for the NoOrg gate. A cleanup job removes viewer memberships older than one
  day, so an abandoned tab never leaves the sample in anyone's org list.
- The org switcher does not list sample orgs as regular workspaces.

### Read-only guarantee

- **Database:** a `BEFORE INSERT OR UPDATE OR DELETE` trigger on every public table with an
  `org_id` column refuses any change to a row of a sample org (old or new row), for every
  caller: authenticated users, `SECURITY DEFINER` functions and the service key alike. A
  trigger, not a policy, because policies do not apply to definer functions or the service
  key. The only way past it is a transaction-local switch (`showflow.sample_write = 'on'`)
  that only the sample functions set: the nightly reseed, provisioning, and opening or leaving
  a sample (which add and remove the visitor's own sample seat). The trigger is named to run
  after the existing `org_id` derivation triggers. A pgTAP test asserts every table with an
  `org_id` column carries it, so a future table cannot slip through. Hire-order PDFs are never
  created for samples (the edge guard below refuses `generate-hire-orders`), so storage needs
  no extra rule.
- **Edge functions:** every function that writes or sends refuses a sample org, through the
  shared org checks in `_shared/auth.ts` (`requireOrgRole`, `requireCronOrRole`) plus
  `send-transactional-email`, and the cron functions skip sample orgs (`getActiveOrgs` excludes
  them), so no digest, expiry, watcher or Airtable poll ever runs for a sample.
- **Notifications and email:** sample artists and admins have no deliverable addresses, and
  the send path refuses sample orgs as a second line of defence.
- **UI:** a banner on every page while in a sample (below), and a global handler that turns
  a refused write into one calm toast ("This is a sample. Changes are off.") instead of a raw
  error. Hiding individual buttons is optional polish, not required for safety.

### Banner

```
Sample workspace. Look around, nothing here can be changed.
[ Admin view | Artist view ]                       [ Back to my workspace ]
```

Plain copy through `t()`, EN and DE (Du-form), no dashes. Uses existing primitives
(`ui-conventions.md`).

### Artist view

What it guarantees (designer's call): the artist view **looks exactly like** the sample
artist's screens, built on the viewer's admin-level reads filtered to that artist on the
client. It is not an RLS-true impersonation, the same as the super-admin view-as today. That
is enough for a read-only sample and avoids a server-side impersonation mechanism. The
builder audits the artist screens for reads that rely on `auth.uid()` server-side (RPCs, RLS
"own rows" filters) and passes the effective artist explicitly where needed.

- The switch sets the app's existing view-as user (`viewAsUser`, read through
  `useEffectiveUserId`) to the sample artist and the effective role to artist.
- Today view-as is a super-admin tool; inside a sample it is allowed for any viewer, and only
  for that sample's fixed artist.
- The sample artist must resolve in `useMyArtist` and the artist screens, which look the
  artist up by user id. Builder's call: a synthetic, non-login auth user linked to the sample
  artist (created with the sample, never able to sign in), or a sample-aware lookup by
  artist id. The first keeps every artist screen unchanged and is preferred.

### Hidden from everything else

Sample orgs are excluded from every surface that counts or iterates orgs (designer's call):
`getActiveOrgs` and every other org-iterating cron, the platform console org list and stats,
the onboarding funnel by workspace type, super-admin user listings, and any usage or billing
counts. The builder lists these in the plan; a pgTAP or unit test pins the main ones.

### Language

The sample's language is the language the visitor's app actually shows (so a visitor whose
org lacks `language_packages`, and therefore runs in English, opens the English sample).
Inside a German sample, `language_packages` is on for that org, so it stays German.

### Funnel

- Record a "sample opened" timestamp per visiting org, so the onboarding funnel can show
  whether people who open the sample go on to send their first ask. Builder decides where it
  lives; it is not a new step in the 17-step board.

## Constraints

- Pooled multi-tenancy (ADR-0003): every read still filters by org; the viewer grant must not
  widen any query to other orgs.
- Migrations are applied by the merge only; seed content lives in SQL functions, not in
  `supabase/seed.sql`.
- Copy: Du-form German, no em or en dashes, vocabulary variables (`{{artist}}`, `{{Show}}`)
  so the staffing sample reads "staff" and "shifts".
- System map (`docs/system-map.md` + `src/data/systemMap.ts`) updated for the nightly reseed,
  the viewer cleanup and the sample exclusions.
- Help center: a short item on the sample, EN + DE.
- Changelog: user-facing, so it goes in the release that ships it.

## Left to the builder

- How the four orgs are created (migration vs super-admin action) and how the wipe works
  (reuse the demo `wipe` path or a sample-specific one).
- The identity for the sample artist (synthetic user preferred).
- Where the "sample opened" timestamp lives.
- Exact card placement on Get running, within existing primitives.
- Whether to hide write buttons anywhere in the sample beyond the global toast.
