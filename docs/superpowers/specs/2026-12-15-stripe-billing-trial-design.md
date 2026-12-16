# Stripe payment gate with a 14 day trial: design

**Status:** Approved 2026-12-16; flow updated to the landing-page-style design the same day
**Date:** 2026-12-15
**Requested by:** Stefan

## Intent

Let a prospect sign up on their own, create their workspace, put a card into
Stripe, and use Showflow Pro for 14 days without being charged. On day 15 Stripe
charges the card automatically. A workspace without a valid subscription is
locked. This is the first piece of a paid product: one plan now, tiers later.

Until today Showflow Pro has no billing at all (the multi-tenancy spec deferred
it) and no public signup (ADR 0005, invite-only). This design adds both.

## Decisions made with Stefan

| # | Decision | Choice |
|---|----------|--------|
| 1 | Who pays | The **organization** (workspace). Every artist, producer and admin in it is covered. |
| 2 | Where the card comes in | **New public self-serve signup.** A prospect creates their own org and adds a card. Reverses ADR 0005 for org creation only. |
| 3 | Plans | **One plan** for now. Its price lives in Stripe, not in code. Tiers are a later, separate design. |
| 4 | Build approach | **Account first, then Stripe hosted Checkout** (see Approaches). |

## Goals

- A stranger can go from the landing page to a working workspace in a few
  minutes: account, workspace, card, dashboard.
- The trial starts only once a card is on file (Checkout collects it always).
- After 14 days Stripe charges automatically; nobody at Showflow does anything.
- Admins can change card, see invoices and cancel themselves (Stripe Customer Portal).
- An org whose subscription is gone is locked, not deleted. Paying again unlocks it.
- Stefan can see each org's billing state in the Platform console and can exempt an org.

## Non-goals

- Tiers, seat limits, usage-based pricing, coupons UI, annual plan switching in app.
  (Coupons and annual prices can still be configured in Stripe and offered in
  Checkout via `allow_promotion_codes`; no app UI for them.)
- Our own card form (Stripe Elements). Checkout and Portal are hosted by Stripe.
- Our own invoice PDFs or dunning emails: Stripe sends those (enable in the Stripe
  dashboard; see Rollout). The one trial email we send ourselves is `trial-ending` on day
  12 (see `stripe-webhook`), because the design promises "We'll email you three days
  before it ends".
- Changing how team members join. Producers and artists still join by invite.

## Anti-goals (would be a failure even if it works)

- **Locking out any existing org.** Every org that exists before this ships, and
  every org Stefan provisions in the Platform console, keeps working with no
  billing record. Billing applies only to self-serve orgs.
- Billing touching demo orgs or the shared sample orgs.
- Card data passing through our servers or our database.
- Blocking an artist from responding to offers because their *producer's* org has
  a billing problem, without the admin being told first (see past_due grace).
- Silently dropping a Stripe event: a missed webhook must self-heal on the next one.

## Constraints from the codebase

- All new UI follows `docs/ui-conventions.md` and the CLAUDE.md hard rules (primitives,
  token-only styling, no dashes in copy, Du-form German, `{{vocabulary}}` nouns,
  copy through `t()` in EN + DE).
- Edge functions export `handle(req, deps)` and use `_shared/http.ts`, `_shared/auth.ts`,
  `realDeps()`. Every new function gets a `[functions.<name>]` block in `supabase/config.toml`.
- New tenant tables carry `org_id`, RLS with the org-isolation template, the RESTRICTIVE
  `org_isolation` policy, and the `zz_sample_readonly_guard` trigger.
- Schema changes go through new migration files only; `types.ts` regenerated, mirrors synced.
- Stripe is a new subprocessor: `src/lib/trust/facts.ts` and the privacy policy EN + DE must
  name it (enforced by `facts.privacy.test.ts`).
- Automation changes update `docs/system-map.md` and `src/data/systemMap.ts` together.

## Approaches considered

1. **Account first, then Stripe hosted Checkout (chosen).** Signup creates the user and
   the org; the org sits locked in `incomplete` until Stripe confirms the trial. Least
   code; Stripe owns card security, 3D Secure and SCA; a prospect who drops out can come
   back and finish. Trade-off: abandoned orgs, cleaned up nightly.
2. **Card first, account created by the webhook.** No abandoned orgs, but a webhook
   failure leaves a card on file with no account, and the return into the app is fragile.
3. **Embedded card form (Stripe Elements) on our own page.** Fully on brand in one page,
   roughly twice the work (SetupIntent, our own 3D Secure handling, more edge cases).

Stefan picked 1.

## The flow, as the prospect meets it

The flow follows the landing-page-style design Stefan asked the build to adopt
(2026-12-16): https://claude.ai/artifact/XmSfwaxFxs5AATMfJGzUL5, code at
`/design/checkout` in stefangth/showflow-pro.landingpage PR 65. Step 1 lives on the
landing page; steps 2 and the return screens live in the app but wear the same look.
"Step N of 3" in each header counts: 1 the form, 2 password and workspace, 3 Stripe.

0. **Both ways in (landing page).** The floating header, the hero and the closing
   section each show "Start free trial" (solid pill) next to "Book a demo" (outline
   pill). The demo path never goes away: landing `/signup` stays the Cal demo page.
   The trial pill goes to `/start`. While `signup_enabled` is false (from `billing-plan`)
   the trial pills are not rendered and the pricing card shows "Book a demo" only.
1. **Pricing (landing `#pricing`, replaces "Let's talk").** Eyebrow "Pricing", "One plan.
   Everything in it." A Monthly / Yearly pill toggle (`role="radiogroup"`); the Yearly
   option carries a badge "N months free" where N is `display.year.months_free` from
   `billing-plan` (computed from the two Stripe prices, never typed in copy; no badge when
   N is below 1). The plan card shows the net price, "per workspace, per month" (or "per
   year"), and "Plus VAT ({{gross}} including 19% German VAT). Billed monthly." or, yearly,
   "Plus VAT ({{gross}} including 19% German VAT). That's {{monthly_equivalent}} a month,
   billed once a year." Button "Start free trial" links to `/start` (`/start?interval=year`
   when Yearly is picked); under it "Card needed. No charge for 14 days. Cancel any time."
   Beside it the "Included" list and "Rather see it first? Book a demo". The "Every plan
   includes" tiles below stay. All numbers come from `billing-plan`; if it returns no
   display price the card shows no price line, never a placeholder.
2. **`/start` (landing page, public).** Left: eyebrow "Start your trial", "Run your season.
   Free for 14 days.", and a three-row timeline: Today "Your trial starts", Day 12 "We
   remind you" (the `trial-ending` email, below), Day 15 "First charge: {{net}} plus VAT"
   with the gross line. Right, a card with: your name, work email (hint "We send a sign in
   link here. No password yet."), workspace name, workspace type as radio cards (one card
   per entry of `ORG_KINDS`, title and description from `ORG_KIND_LABELS`, served by
   `billing-plan` as `org_kinds` so the landing page never hard-codes them; Stefan,
   2026-12-16), a Cloudflare Turnstile widget, two required checkboxes (terms and privacy
   policy; "I want ShowFlow to start right away, before the 14 day withdrawal period ends.")
   with "Signing up as a consumer? Read your right of withdrawal." linking to
   `/terms#withdrawal`, the button "Start your 14 day trial", the line "We ask for a card.
   You won't be charged before {{trial_end_date}}. Cancel any time before then." (date
   from `billing-plan`'s `trial_days`), and "Already on ShowFlow? Sign in" (app `/login`).
   The `interval` from the query string rides along hidden. App `/signup` redirects to
   `APP_META.MARKETING_URL + '/start'`, keeping `?interval`.
3. The form posts cross-origin to a new public edge function **`self-serve-signup`**
   (`verify_jwt = false`; `_shared/http.ts` already answers CORS with `*`), not a client
   `auth.signUp`, so Supabase's project-wide "Allow new users to sign up" stays **off**.
   Body `{ name, email, org_name, org_kind, interval, terms_accepted, start_now,
   turnstile_token, lang }`. It refuses with 403 unless the platform setting
   `self_serve_signup_enabled` is true and with 400 unless both checkboxes are true. It
   validates input and the Turnstile token (siteverify `hostname` must be the landing
   host, env `SIGNUP_TURNSTILE_HOSTNAME`), claims the per-email `claim_login_link_slot`
   cooldown (a tripped cooldown returns the same 200 and sends nothing), responds 200, and
   does the rest **after** responding (`EdgeRuntime.waitUntil`), so response timing and
   body are identical for every branch after validation (a failed Turnstile check or a
   tripped cooldown answers faster; neither reveals whether the account exists):
   - an unconfirmed account that has a pending `org_invitations` row is an invitee, not a
     squatter: it is handled like a confirmed account (magic link only, metadata untouched);
   - no account, or an unconfirmed one: create the user if missing **without a password**,
     store `full_name`, `signup_org_name`, `signup_org_kind`, `signup_interval`,
     `signup_start_now_at` (the consent timestamp for section 356 (4) BGB) in
     `user_metadata`, and send a confirmation magic link through a new branded Resend
     template `signup-confirm` (registry + EN/DE), same pattern as `send-login-link`;
   - a confirmed account: send a magic link to `/signup/workspace` (that user takes the
     "Start your own workspace" path).
   The magic link always points at the **app** origin (`appUrl(deps.env)`), never at the
   request's origin, since the request comes from the landing page.
   Because no password exists until the email owner has clicked the link, an attacker who
   submits someone else's address gains nothing: there is no credential to pre-seed, which
   rules out account pre-hijacking.
4. **`/start`, sent (landing page).** "Check your inbox. One click to confirm it's you. We
   sent a link to {{email}}. Open it on this device to set a password and continue."
   Buttons "Open Gmail" and "Open Outlook", then "Nothing after a minute? Check spam, or
   send it again." (resend posts the same body again; the cooldown applies). The same
   screen shows whether or not the email has an account.
5. The link lands on `/auth/callback?redirect=/signup/workspace`; clicking it is what
   confirms the email.
6. **`/signup/workspace`** (app, authenticated, outside the org gate, landing look, "Step 2
   of 3"). Left: eyebrow "Email confirmed", "Almost there. Secure your account.", and three
   reassurances: "Card details never touch ShowFlow. Stripe handles payment, 3D Secure and
   invoices." / "No charge today. Your first payment is on {{date}}." / "Everything is on.
   All modules, unlimited {{shows}} and {{artists}}." Right, a card: email (read only),
   password (only for a user without one; `updateUser` with the existing password schema),
   a divider, workspace name and workspace type (the same `ORG_KINDS` radio cards,
   prefilled from metadata, editable), a plan summary row "ShowFlow, monthly" (or yearly)
   with "14 days free, then {{net}} plus VAT" and "{{gross}} including 19% German VAT"
   (no trial words for a user who has used theirs), "Continue to payment", and "Secure
   checkout by Stripe". The interval comes from `signup_interval` (default month); there is
   no toggle on this page, switching later happens in the Customer Portal. A signed-in user
   who arrives from `NoOrgScreen` or the org switcher sees no password field and the
   monthly summary, and must tick the "start right away" checkbox here (shown only when
   `signup_start_now_at` is missing). The button calls `billing-checkout`, which creates the
   org (if this user has no self-serve org yet) and returns a Stripe Checkout URL.
7. **Stripe Checkout ("Step 3 of 3")**: card, billing address, tax id (optional). Shows "14
   days free, then {{price}}". It is Stripe's hosted page, so the look comes from Stripe's
   branding settings (Rollout step 2): background #050507, brand colour #6E5CF6, accent
   #A88EFF, rounded shapes, the ShowFlow glyph and light wordmark, product name "ShowFlow",
   description "Booking for live productions. 14 days free." Success returns to
   `/billing/return?session_id=…`; cancel returns to `/signup/workspace` with the org still
   `incomplete`.
8. **`/billing/return`** (app, landing look) has three states:
   - waiting: spinner, eyebrow "Payment details saved", "Setting up your workspace. This
     takes a few seconds. Keep this tab open." It polls the org's billing row (React Query,
     2 s interval) until status is `trialing` or `active`, and calls `billing-sync` once
     after 10 s;
   - ready: check mark, eyebrow "Your trial is on", "Welcome to ShowFlow. {{org}} is ready.
     Your trial runs until {{date}}. We'll email you three days before it ends." and one
     button "Open your workspace" (no automatic redirect);
   - slow (no confirmation after 30 s): "Still waiting on Stripe. This is taking longer than
     usual. Your card is saved with Stripe and nothing is charged twice." Buttons "Check
     again" (`billing-sync`, then poll again) and "Contact support" (mailto the support
     address in `APP_META`).
9. From then on: the dashboard's first-run onboarding as today; the admin invites the team.

The app pages in steps 6 and 8 use the landing look within the app's UI conventions: a new
`SignupShell` layout in `src/components/signup/` (mini header with the wordmark and the step
label, centered or split layout) built from existing primitives, with any new colour (the
dark ground and violet glow) added as tokens in `src/index.css` and `tailwind.config.ts`,
never as raw values in feature code. The pages render dark regardless of the app theme.

An existing Showflow user (already a member of an invited org) can also start a new
workspace: `NoOrgScreen` gets a secondary "Start your own workspace" link to
`/signup/workspace`, and the org switcher gets "New workspace". A user may own several
self-serve workspaces, each billed separately, but only the **first** gets a trial: one
trial per user (ledger, see Abuse). Later workspaces go through Checkout without a trial,
and the signup copy says so.

## Data model

New migration, new table **`org_billing`** (one row per *billed* org):

| column | type | notes |
|---|---|---|
| `org_id` | uuid PK, FK organizations ON DELETE CASCADE | |
| `stripe_customer_id` | text unique, null | created before Checkout |
| `stripe_subscription_id` | text unique, null | set from the webhook |
| `status` | text, check in Stripe subscription statuses plus `incomplete` | `incomplete`, `trialing`, `active`, `past_due`, `unpaid`, `canceled`, `incomplete_expired`, `paused` |
| `trial_end` | timestamptz null | |
| `current_period_end` | timestamptz null | |
| `cancel_at_period_end` | boolean default false | |
| `had_subscription` | boolean default false | set once any subscription links; never cleared; blocks a second trial on the same org |
| `trial_ending_sent_at` | timestamptz null | set when the day 12 `trial-ending` email went out; one per subscription, cleared when a new subscription links |
| `price_id` | text null | for tiers later |
| `past_due_since` | timestamptz null | set when the status changes into `past_due` (our own transition, not a payload timestamp), cleared when it leaves. All writes go through one SECURITY DEFINER RPC `apply_subscription_state(p_org, …)` that reads the old row `for update` and writes the new one in a single transaction, so concurrent events can't lose the transition |
| `last_sync_at` | timestamptz null | throttle for `billing-sync` (refuses with 429 if under 10 s ago) |
| `action_url` | text null | Stripe hosted invoice URL while a payment needs 3D Secure confirmation |
| `created_by` | uuid FK auth.users | the self-serve signer |
| `created_at`, `updated_at` | timestamptz | `update_updated_at_column()` trigger |

New table **`billing_trial_ledger`** (`user_id uuid PK`, `email_hash text unique` (salted
SHA-256 of the normalized email, never the address; the salt is the edge secret
`BILLING_HASH_SALT`, never stored in the database, and is not rotated: rotating it would
reset trial history, so a rotation is a deliberate, documented reset), `trial_started_at`): records who has used a trial. **No FK to `organizations`**, so it
survives org deletion and abandoned-signup cleanup. Trial eligibility in `billing-checkout`
checks this ledger (by user id and by normalized email), plus the org's `had_subscription` flag (see `billing-checkout`).
`email_hash` is unique too, so a race between two Checkouts from different
accounts with the same normalized email is caught at the webhook the same way as a
`user_id` conflict.
Service role only; not tenant-scoped. Lawful basis: legitimate interest in preventing trial
abuse (GDPR Art. 6(1)(f)). Rows are kept 3 years, then purged by `billing-cleanup`; the privacy policy states that
this fraud-prevention record is retained after an erasure request on that basis;
`anonymize_user` sets `user_id` to a random uuid (the hash stays, so the trial stays used);
`export_my_data` includes the row. Listed in the privacy policy retention table.

Plus on **`organizations`**: `billing_mode text not null default 'exempt' check in ('exempt','stripe')`,
and a check that `billing_mode = 'exempt'` whenever `is_demo` or `sample_kind is not null`.
Every existing org becomes `exempt` by default; only `self_serve_create_org` sets `stripe`.
Stefan can flip an org between the two in the Platform console.

New table **`stripe_events`** (`id text PK` = Stripe event id, `type`, `received_at`,
`processing_started_at` null, `processed_at` null, `org_id` null): webhook log. An event counts as handled only once
`processed_at` is set, so a handler that fails mid-way is retried by Stripe and applied then. Not tenant-scoped for writes; service role only;
no client policies. Purged after 90 days by the existing cleanup pattern.

RLS on `org_billing`: members read their org's row (`is_org_member`); no insert/update/delete
policies for `authenticated` (writes are service role from edge functions only); RESTRICTIVE
`org_isolation`; `zz_sample_readonly_guard`. Super-admins read all (existing helper pattern).

New RPC **`self_serve_create_org(p_name, p_kind)`** SECURITY DEFINER, granted to
`service_role` only and called by `billing-checkout`, not by browsers. It takes the user id
as an argument from the verified JWT. It checks `self_serve_signup_enabled` itself, so the
flag cannot be bypassed by calling it directly, and requires the user to have a confirmed
email. Name and kind come from `billing-checkout`'s validated body, so new signups and
existing users starting another workspace use the same path. If the caller
already has an `incomplete` self-serve org it **renames** that org to the new name and kind
and returns it (at most one unpaid workspace per user; `/signup/workspace` says "This replaces your
unfinished workspace {{name}}" when one exists, so nothing is renamed silently; enforced by a unique partial index on
`org_billing(created_by) where status = 'incomplete'`); otherwise it creates the org (`billing_mode='stripe'`,
slug derived from the name with a numeric suffix on collision), the caller's `admin`
membership, the `org_billing` row (`incomplete`), and seeds entitlements and the "off"
booking flow the same way `provision-org` does (extract that seeding into a shared helper
rather than copying it). Returns `org_id`.

## Access rule

One pure function, `billingAccess(org, billingRow, now)` (`now` passed in so it stays pure) in `src/lib/billing.ts`, mirrored to
`supabase/functions/_shared/billing.ts` via `sync:mirrors` (block mode):

| condition | access | what members see |
|---|---|---|
| `billing_mode = 'exempt'`, demo org, sample org | `full` | nothing new |
| `billing_mode = 'stripe'` but **no `org_billing` row** (Stefan just flipped an existing org) | `full` | admins: banner "Add a card to keep using Showflow Pro" with a Checkout button (no trial). Never locks an org that was working. |
| `trialing`, `active` | `full` | admins: a small "Trial ends {{date}}" pill in the sidebar during the trial |
| `past_due` for up to 30 days | `full` (grace) | admins: a warning banner "Your last payment failed. Update your card." linking to the Portal; others see nothing |
| `incomplete` | `locked` | admins: "Finish adding your card" screen with a Checkout button; others: "Waiting on your admin" (with the personal data export) |
| `canceled`, `unpaid`, `incomplete_expired`, `paused` | `locked` | admins: "Your subscription has ended" with "Reactivate" (new Checkout, **no** second trial) and "Export your data" (v1: the
existing personal `export_my_data`; a whole-workspace export for org admins is a follow-up); others: "Waiting on your admin" (with the personal data export) |

Grace on `past_due` lasts as long as Stripe's own retry schedule (configured in Stripe,
recommended: retry for 2 weeks, then mark the subscription **unpaid**). Our own
ceiling (below) is the one place the app counts days. Because that schedule lives in the Stripe dashboard, the System Health
tab flags any org that has been `past_due` for more than 21 days (from `org_billing.past_due_since`; no Stripe API exposing the dashboard retry setting was found), so a
misconfigured schedule can't leave `past_due` running silently.

### Where it is enforced

- **Hard ceiling:** `past_due` with `past_due_since` older than 30 days counts as `locked`,
  even if Stripe is still retrying, so a misconfigured retry schedule can't grant unlimited
  free access. `org_billing.past_due_since` is the source of truth; the same trigger that
  maintains `billing_locked` copies it to `organizations.billing_past_due_since`, and both
  the System Health check and the ceiling read the `organizations` copy. It is denormalized onto `organizations` next to
  `billing_locked`, and `billing_allows` evaluates
  `not billing_locked and (billing_past_due_since is null or billing_past_due_since > now() - interval '30 days')`
  on that one row, so the ceiling applies the moment it passes, with no cron involved.
- **Exempt from the lock:** the routes `/signup/workspace`, `/billing/return` and
  Settings > Billing render outside the billing gate; the functions `billing-checkout`,
  `billing-portal`, `billing-sync` and `billing-plan` skip the `402 billing_locked` check.
- **UI:** `ProtectedRoute` checks `billingAccess` right after the suspended-org check and
  renders a new `BillingLockedScreen` (same shape as `SuspendedOrgScreen`, including the
  org switcher for multi-org users). Super-admins bypass, like suspension.
- **Background work:** `getActiveOrgs()` in `_shared/settings.ts` gains an
  `{ includeLocked }` option and excludes locked orgs by default, using the **same SQL
  predicate** as `billing_allows` (flag plus the 30 day ceiling), so a time-locked org stops
  background work at the same moment it locks in the UI (tested), so
  digests, Airtable polling and watchers stop for them, and no emails go out on behalf
  of a locked workspace. **Exception:** offer expiry keeps running for locked orgs: `expire-offers`
  calls `getActiveOrgs(admin, { includeLocked: true })` and its sweep sends nothing, so an offer sent before the lock can't be accepted
  long after its response window once the org is reactivated.
- **Server-side (v1, not advisory):** `organizations.billing_locked boolean not null default
  false` is a denormalized flag kept in sync by a trigger on `org_billing` and on
  `organizations.billing_mode` (same answer as `billingAccess`). Policies read it through a
  `billing_allows(p_org)` STABLE helper that is a single indexed column read, so the per-row
  cost on large lists (bookings, show_dates) stays at the level of the existing
  `is_org_member` check; the PR notes an `EXPLAIN ANALYZE` before and after on bookings for
  a 5k-row org, with an acceptance threshold of under 5% regression, and the same check on
  `show_dates` and `artists`. The helper is added to the RESTRICTIVE `org_isolation` policy of every
  tenant table, and to the `hire-orders` storage bucket's select policy for producers and
admins (a linked artist can still download an order already issued to them, since a signed
contract is their own record), **except** `organizations`, `org_memberships`, `org_billing`,
  `profiles` and `notifications`, which a locked org still needs to render the lock screen,
  switch orgs and see billing notices. `requireOrgRole` and `requireFeature` in
  `_shared/auth.ts` return `402 billing_locked` for a locked org, except in the billing
  functions themselves. Super-admins and the service role bypass, as today. Without this an
  `incomplete` org's admin could use the product through the REST API without ever adding a
  card (review finding). pgTAP proves a locked org's admin cannot read or write shows,
  bookings or artists, and that an exempt org is unaffected. A pgTAP guard (like
  `sample_readonly_guard.test.sql`) fails when any `org_id` table outside the exclusion list
  lacks `billing_allows` in its policies, so new tables can't silently open a hole. pgTAP
  also asserts an org admin cannot update `billing_mode`, `billing_locked` or
  `billing_past_due_since` on `organizations`, and that `delete_abandoned_signup_org`
  refuses an org with a linked subscription. A Deno
  test enumerates every edge function that takes an `org_id` and asserts it goes through
  `requireOrgRole`/`requireFeature` (so gets the 402) or is on the billing allowlist.
  Service-role and SECURITY DEFINER paths bypass RLS by design; the ones that must keep
  working for a locked org are `expire_soft_bookings` (offer expiry), the billing functions,
  `export_my_data`, `delete-my-account` and `billing-cleanup`, each with a pgTAP or Deno
  test against a locked org. Realtime still delivers `org_billing` and `organizations`
  changes (both excluded), so the lock screen unlocks live.
- **Artists and producers in a locked org:** they see the "Waiting on your admin" screen
  for that org and switch to their other orgs as with a suspended org; nothing changes in
  their other orgs. Pending offers in the locked org simply expire (the expiry sweep runs as
  `expire_soft_bookings`, a SECURITY DEFINER function, so the lock doesn't block it; it
  sends no notifications). Members get the lock notice described below.
- **Notice on lock:** one transition, one notice per person: admins get "Your workspace is
  locked" (with the next step), other members get "{{org}} is paused". Nobody gets both.

## Edge functions

All use `realDeps()`; Stripe client constructed in a new `_shared/stripe.ts` via
`npm:stripe` with `Stripe.createFetchHttpClient()`, injected through `Deps` so tests fake it.

- **`billing-checkout`** (`verify_jwt = true`). Body `{ org_id? , org_name?, org_kind?, app_origin }`;
  `org_kind` validated with `isOrgKind`, `org_name` trimmed and limited to 1 to 80 characters.
  Without `org_id`: calls `self_serve_create_org`. With `org_id`: requires
  `requireOrgRole(org_id, ['admin'])` and `billing_mode='stripe'`. Creates the Stripe
  customer if missing (metadata `org_id`, email of the caller, name = org name), then a
  Checkout Session: `mode: 'subscription'`, `line_items: [{ price: STRIPE_PRICE_ID, quantity: 1 }]`,
  `payment_method_collection: 'always'`, `subscription_data.trial_period_days: 14` **only if
  the user has no row in `billing_trial_ledger` and the org has never had a subscription**
  (`org_billing.stripe_subscription_id is null`, and `org_billing.had_subscription` is
  false, a flag that is never cleared). Trials are per user **and** per org, so a
  different admin reactivating a lapsed org gets no trial, `subscription_data.metadata.org_id`,
  `client_reference_id: org_id`, `allow_promotion_codes: true`, `billing_address_collection:
  'required'`, `tax_id_collection.enabled: true`, `automatic_tax.enabled` per decision Q2,
  `locale` from the app language, and before creating a session it lists open Checkout
  Sessions for the customer and expires those created more than 30 seconds earlier (two
  admins clicking at once each keep their own), so only one can complete at a time, `success_url`/`cancel_url` on `app_origin` (validated with
  the existing `appOrigin` helper). Returns `{ url }`. Refuses with 409 if the org already
  has a `trialing`/`active`/`past_due` subscription.
- **`billing-portal`** (`verify_jwt = true`). `requireOrgRole(org_id, ['admin'])`; returns a
  Customer Portal session URL with `return_url` = Settings > Billing.
- **`billing-sync`** (`verify_jwt = true`). Org admin (plus super-admin), throttled to one
  Stripe call per org per 10 seconds via a single conditional
  `update org_billing set last_sync_at = now() where org_id = $1 and (last_sync_at is null or last_sync_at < now() - interval '10 seconds') returning 1`
  (no row back means 429); fetches the org's subscription from
  Stripe and upserts `org_billing`. Used by `/billing/return` when the webhook lags, and by
  a super-admin "Re-sync" button. Idempotent.
- **`stripe-webhook`** (`verify_jwt = false`). Verifies `Stripe-Signature` with
  `constructEventAsync` + `createSubtleCryptoProvider()` against `STRIPE_WEBHOOK_SECRET`;
  400 on failure. Edge functions can't hold a transaction across PostgREST calls, so the
  claim is a SECURITY DEFINER RPC `claim_stripe_event(p_id, p_type)`: it inserts the row or,
  if it exists, takes it only when `processed_at` is null and `processing_started_at` is null
  or older than 2 minutes (a lease), stamping `processing_started_at = now()`. It returns
  `done`, `busy` or `claimed`. `done` → 200; `busy` → 503 so Stripe retries later (lease 2 minutes);
  `claimed` → process, then `complete_stripe_event(p_id)` sets `processed_at`, 200. A handler error returns 500 with
  `processed_at` still null, so Stripe's retry applies the event. Handles:
  - `checkout.session.completed` → link `stripe_subscription_id` to the org from
    `client_reference_id`, then fetch the subscription and upsert.
  - `customer.subscription.created|updated|deleted|paused|resumed` → upsert from the
    subscription object (org from `metadata.org_id`, falling back to the customer lookup).
  - `invoice.payment_failed` → in-app notification to the org's admins ("Payment failed").
  - `invoice.payment_action_required` → the first charge on day 15 can need 3D Secure. Store
    the invoice's `hosted_invoice_url` on `org_billing.action_url` and show admins a banner
    "Confirm your payment" linking to it; cleared on the next `invoice.paid`.
  - `invoice.paid` → clears `action_url`.
  - `price.updated` → refreshes the `billing_plan_display` setting.
  - `customer.subscription.trial_will_end` → in-app notification to admins and the
    `trial-ending` transactional email (new template, EN and DE) to every org admin: trial
    end date, the first charge (net and gross), and a "Manage billing" link to Settings >
    Billing for card changes or canceling. Stripe fires this event three days before the
    trial ends (general knowledge, not checked against Stripe's docs from here; the builder
    confirms it), which is day 12 of 14. Sent once per subscription, recorded in
    `org_billing.trial_ending_sent_at`. Stripe's own 7 day reminder stays on as well.
  Reactivation writes the new `stripe_subscription_id` over the old one. An event for a
  subscription other than the org's current one is ignored **only when the current one is
  live** (`trialing`, `active`, `past_due`); otherwise the event's subscription becomes the
  current one, so a `subscription.created` arriving before `checkout.session.completed`
  still links. When two subscriptions are both live, nothing is cancelled until the
  `checkout.session.completed` link step for the newer one has run; then the one that is
  **not** linked as current is cancelled, never one tied to this org's latest
  `checkout.session.completed`. This auto-cancel ships in **log-only mode** (platform setting
  `billing_autocancel_enabled`, default false): it records the would-be cancellation in
  `platform_audit_log` and alerts super-admins, and is switched on only after it has been
  observed to choose correctly.
  Every handler re-reads the subscription from Stripe rather than trusting the payload, so
  event order does not matter and there is no timestamp gating. Returns 200 for unhandled
  types. An event for an org that no longer exists (deleted by cleanup) is logged, marked
  processed and acknowledged with 200, and the orphaned subscription is cancelled in Stripe.
- **Cleanup:** a nightly `billing-cleanup` cron (`X-Cron-Secret`) deletes self-serve orgs
  still `incomplete` after 7 days, and their Stripe customers. Before deleting, it expires any
open Checkout Session for the org (`checkout.sessions.expire`), so nobody can complete a
payment for a deleted workspace, and lists the customer's subscriptions in Stripe: if any
is live (a webhook outage hid it), it runs `billing-sync` instead of deleting. `delete_org` requires a
  super-admin `auth.uid()`, so it is **not** reused: a new narrow RPC
  `delete_abandoned_signup_org(p_org)`, granted to `service_role` only, deletes an org only
  if `billing_mode='stripe'`, billing status `incomplete`, older than 7 days, exactly one
  member and no shows. pgTAP covers each refusal.
- **Retention of lapsed workspaces (Q5):** `org_billing.lapsed_at` is set by
  `apply_subscription_state` when the status enters `canceled`, `unpaid` or
  `incomplete_expired`, and cleared when it returns to `trialing` or `active` (a restart
  cancels the pending deletion). The same nightly `billing-cleanup` run, which reads
  locked orgs too (`getActiveOrgs` with `includeLocked`):
  - at `lapsed_at + 11 months` and at `lapsed_at + 12 months - 7 days`, emails every org
    admin through a new transactional template `workspace-deletion-warning` (EN and DE),
    once each, recorded in `org_billing.deletion_warned_30_at` / `deletion_warned_7_at`;
  - at `lapsed_at + 12 months`, first cancels any Stripe subscription still live for the
    customer, then calls a new RPC `delete_lapsed_org(p_org)` (service_role only) that
    deletes the org only if `billing_mode='stripe'`, `lapsed_at` is at least 12 months old,
    the status is still lapsed, and both warnings were sent. pgTAP covers each refusal.
  - Any other org deletion (super-admin `delete_org`) of a `stripe` org with a live
    subscription cancels that subscription first, through `billing-admin`.
- **`billing-plan`** (`verify_jwt = false`, called from the landing page and the app):
  `GET ?lang=en|de` returns
  `{ signup_enabled, trial_days, org_kinds: [{ kind, title, desc }], display: { month, year } }`.
  Each of `display.month` and `display.year` is `{ net, gross, currency,
  monthly_equivalent_net }` (formatted strings for the requested language; `gross` adds 19%
  German VAT; `monthly_equivalent_net` is the yearly net divided by 12) or null, and
  `display.year` also carries `months_free` = round((12 × monthly net − yearly net) ÷
  monthly net), which feeds the "N months free" badge. `org_kinds` comes from the mirrored
  `ORG_KINDS` / `ORG_KIND_LABELS` in `_shared/orgKind.ts`, so a new workspace type shows up
  on `/start` with no landing page change. Prices are read from a `billing_plan_display`
  platform setting that `billing-admin` refreshes from Stripe (and the webhook refreshes on
  `price.updated`), so a public request never calls Stripe. Response cached 5 minutes
  (`Cache-Control: public, max-age=300`). Rollout step 2 seeds the setting by running
  `billing-admin` "Refresh plan" once after the secrets are set; while it is empty both
  pages show no price line rather than a made-up one.
- **`billing-admin`** (`verify_jwt = true`, `requireSuperAdmin`): set billing mode (refuses
  `stripe` for demo and sample orgs; a DB check constraint enforces the same), cancel at
  period end, and re-sync. Writes `platform_audit_log`.

Every new function (`self-serve-signup`, `billing-plan`, `billing-checkout`, `billing-portal`,
`billing-sync`, `billing-admin`, `stripe-webhook`, `billing-cleanup`) gets a `config.toml` block.

Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `STRIPE_PRICE_ID_YEARLY`,
`TURNSTILE_SECRET_KEY`, `SIGNUP_TURNSTILE_HOSTNAME`. Test-mode keys first.
No `VITE_` Stripe key is needed: the browser only follows URLs.

## Frontend

Visual design:
- Signup flow (pricing, `/start`, inbox, `/signup/workspace`, Stripe branding, return
  screens), in the landing page's look, which the build follows (Stefan, 2026-12-16):
  https://claude.ai/artifact/XmSfwaxFxs5AATMfJGzUL5 (code: landing PR 65, `/design/checkout`).
- In-app screens (trial pill, payment-failed banner, Settings > Billing, paused workspace
  for admins and members, login link, Platform console column), drawn from the app code:
  https://claude.ai/artifact/4GSWfAQ2SaXkvnwD5NUuQT. Its signup boards are marked as
  replaced by the landing-style flow.

- `src/data/billing.ts` (`fetchOrgBilling`, `startCheckout`, `openPortal`, `syncBilling`) +
  `src/hooks/useBilling.ts`; query key domain `['billing', ...]`; add `org_billing` to
  `REALTIME_INVALIDATIONS` so a webhook update unlocks the app live.
- Pages: `ROUTES.SIGNUP` becomes a redirect to `APP_META.MARKETING_URL + '/start'`
  (query string kept), replacing today's redirect to `/login`; `SignupWorkspacePage`
  (`ROUTES.SIGNUP_WORKSPACE`, authenticated, outside the org gate), `BillingReturnPage`
  (`ROUTES.BILLING_RETURN`, three states), both inside the new `SignupShell` (landing look,
  see the flow); `BillingLockedScreen`; `OrgKindCards` (radio cards over `ORG_KINDS`,
  shared by the signup page and reusable where `OrgKindSelect` is too small).
- **Settings > Billing** tab (admins of `stripe` orgs only): status, trial end or next
  charge date, "Manage billing" (Portal). Exempt orgs don't see the tab.
- Login page offers both paths (Stefan, 2026-12-16): "New here? Start a free trial or book a demo".
  "Start a free trial" links to the landing page's `/start` (`APP_META.MARKETING_URL` +
  `/start`); "Book a demo" keeps today's link to the
  landing page demo form (`APP_META.MARKETING_URL` + `/signup`). While signups are off, only
  "Book a demo" shows, as today.
- Platform console > Organizations: a billing column (Exempt, Trial until …, Active,
  Past due, Locked) and in `EditOrgDialog` a billing mode switch plus "Re-sync from Stripe".
  Flipping a `stripe` org with a live subscription to `exempt` asks for confirmation and
  sets the Stripe subscription to cancel at period end (via `billing-admin`, super-admin
  only), so Stripe never keeps charging an exempt org. Flipping to `stripe` creates no row
  (see the access table).
- New i18n namespace `billing` (EN + DE). New terms in `src/i18n/terms.ts`.
- Page minis: none for the public signup and return pages (no module to explain);
  Settings > Billing is a tab, not a route. State "No mini." in the PR.
- Help center: add EN + DE items "How does the trial work", "How do I change my card or
  cancel", "What happens if a payment fails".

## Landing page (stefangth/showflow-pro.landingpage)

Step 0 to 4 of the flow are landing page work, built in that repo in the same release,
reading everything variable from `billing-plan`:
- `#pricing` section replacing "Let's talk", with the interval toggle and both buttons;
  header, hero and closing call to action get the trial and demo pair.
- `/start` page (form, Turnstile widget, sent state, "Signups open soon" with "Book a demo"
  while `signup_enabled` is false), `noindex` until launch.
- Remove `/design/checkout` (`CheckoutDesign.tsx`) once the real pages exist.
- Follows that repo's CLAUDE.md: showcase kit, `--sc-*` colours, no dashes or exclamation
  marks, `sections.test.tsx` passes.
- The landing page has no Supabase client; it calls the two public functions with `fetch`
  and the public anon key (`apikey` header), configured as `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY` in its environment.

## Abuse and safety

- Email confirmation is required before an org can be created (`self_serve_create_org`
  checks `email_confirmed_at`).
- `self-serve-signup` is public and sends email, and `generateLink` goes through the admin
  API, so Supabase's auth rate limits do not cover it. It therefore requires a Cloudflare
  Turnstile token (verified server-side; new secret `TURNSTILE_SECRET_KEY`, public site key
  `VITE_TURNSTILE_SITE_KEY` in the landing page's environment, where the widget renders;
  the site key's allowed hostnames list only the landing host; Cloudflare added as a subprocessor) and applies a per-IP limit
  (5 per hour, keyed on the **first** address in `x-forwarded-for`, assumed to be the
connecting client as set by the Supabase edge gateway; **unverified, the builder must
confirm which hop the gateway appends before relying on it**, and fall back to Turnstile
alone if it can't be trusted) in a small `signup_throttle` table (hashed IPs, see Docs and compliance), on top of the per-email cooldown.
- `billing-cleanup` also deletes **unconfirmed** auth users created by `self-serve-signup`
  (marked by the `signup_org_name` metadata) after 7 days, so abandoned or squatted
  addresses free up for their real owner.
- Trial ledger timing: the ledger row is written **only** by the webhook when a subscription
  with a trial is confirmed (`trialing`), never at Checkout creation, so abandoning Checkout
  does not burn a trial. Duplicate detection is **per user**: when a `trialing`
  subscription lands and the ledger insert hits the `user_id` PK (the same user got a
  second trial through concurrent Checkouts, for the same org or another one), the webhook
  cancels that subscription in Stripe without charge, and notifies the user in-app **and by
  email** that the trial is already used, with a button to a no-trial Checkout.
- The email part of the ledger check is a soft check: emails are lowercased and, for
  Gmail and Googlemail only, dots and `+tag` are stripped. Other plus-addressing still gets
  through; Radar's trial abuse setting is the real backstop.
- One trial per user account; a reactivation Checkout never includes a trial. (A person
  with many email addresses can still get several trials; Stripe Radar plus card
  fingerprint checks are a later hardening step if that happens.)
- Cards never touch our servers. We store only Stripe ids and statuses.
- Webhook is signature-verified and idempotent; the handlers re-fetch from Stripe.

## Docs and compliance in the same PR

- New ADR `0014-self-serve-signup-and-billing.md`; ADR 0005 marked "amended by 0014".
- `docs/adr/README.md` key decisions; CLAUDE.md edge function list, architecture tree, the
  "Test accounts" onboarding paragraph and the "/signup redirects to /login" line (now
  "/signup redirects to the landing page's /start"); the landing repo's CLAUDE.md gets the
  `/start` page and the `billing-plan` dependency, like `changelog.json`.
- Stripe and Cloudflare (Turnstile) added to `SUBPROCESSORS` in `src/lib/trust/facts.ts` and
  to the privacy policy EN + DE (payment data, retention per Stripe's legal obligations;
  Turnstile bot check). `signup_throttle` stores hashed IP addresses (SHA-256 with a server
  salt, never raw) and is purged after 24 hours by `billing-cleanup`; listed in the
  retention table.
- `docs/system-map.md` + `src/data/systemMap.ts`: the webhook and cleanup automations.
- `public/changelog.md` + regenerated JSON, version bump (MINOR).

## Rollout

1. Ship dark (and do not flip the setting below until the terms at
   `https://showflow.pro/terms` are updated for the five gaps listed under Q3 and the
   withdrawal section of Q6): landing `/start` exists but shows "Signups open soon" with
   "Book a demo", and the trial pills on the landing page and the login page trial link
   (always next to the demo link, never instead of it) appear only when Stefan flips the
   platform setting `self_serve_signup_enabled` (default false), read through
   `billing-plan`'s `signup_enabled`.
2. Stefan, in the Stripe dashboard (test mode first): create the product and price, enable
   Customer Portal (cancel, update card, invoices), enable trial reminder and failed payment
   emails (the card networks require a reminder before a trial converts; Stripe sends it 7
   days before with a cancel link), enable the "confirm payment" emails for 3D Secure,
   turn on Radar's free trial abuse protection, set Smart Retries (default up to 8 retries
   within 2 weeks) to end in **unpaid**, register the webhook endpoint with
   the events above (including `invoice.paid`, `invoice.payment_action_required` and `price.updated`),
   set Checkout branding (Settings > Branding: background #050507, brand #6E5CF6, accent
   #A88EFF, rounded shapes, the ShowFlow glyph and light wordmark, the sans font closest to
   Geist), name the product "ShowFlow" with the description "Booking for live productions.
   14 days free.", create the Turnstile site with the landing host, then set the secrets
   in Supabase and the landing page environment.
3. Test the whole flow in test mode with Stripe test cards (including 3D Secure and a
   declined card at trial end via a test clock).
4. Switch to live keys, flip the setting.

## Follow-ups (not in this build)

- German e-invoicing (XRechnung / ZUGFeRD) for B2B invoices: needs a Stripe add-on or a
  partner; the obligation to issue phases in from 2027/28.
- A whole-workspace export for org admins (see above).

## Testing

- Unit: `billingAccess` truth table; trial eligibility against the ledger after org deletion; data functions with `supabaseFake`; the signup and
  locked screens' render states.
- Edge (Deno): every webhook event type with a faked Stripe client, signature failure, a
  duplicate event, a first attempt that throws then a retry that applies, a stale payload
  where the fresh Stripe state wins; `billing-checkout` trial vs no-trial and the
  409 path.
- pgTAP: `org_billing` RLS (member read, no client write, cross-org isolation),
  `self_serve_create_org` (unconfirmed email refused, flag off refused, returns existing
  incomplete org), sample guard.
- e2e (app): `self-serve-signup` called directly (the form lives on the landing page) →
  magic link from the local mail catcher → `/signup/workspace` → (Checkout stubbed at the
  edge) → `/billing/return` waiting, ready, then "Open your workspace" → dashboard; the
  slow state with the webhook held back; locked screen for a `canceled` org.
- Landing repo: `/start` renders the `org_kinds` it is given (two and three kinds), hides
  the trial pills when `signup_enabled` is false, and builds `/start?interval=year` from the
  toggle; the months-free badge is hidden when `months_free` is below 1.

## Decisions on the open questions (Stefan, 2026-12-15)

- **Q4 modules:** every module is on for self-serve workspaces (Hire orders, Language
  packages, booking engine entitlement). The booking flow preset still starts "off" until
  the admin configures it, as for provisioned orgs.
- **Q1 price:** set in the Stripe dashboard, not in code. One Price with USD and EUR via
  `currency_options`; Checkout picks the currency from the customer's location (IP) and
  falls back to the default currency. Amounts still to be chosen by Stefan in Stripe.
- **Q2 VAT:** Stefan's German sole proprietorship charges VAT normally (no
  Kleinunternehmerregelung; corrected 2026-12-16). So Stripe Tax is **on**
  (`automatic_tax.enabled: true`, `billing_address_collection: 'required'`,
  `tax_id_collection.enabled: true`, `customer_update: { address: 'auto', name: 'auto' }`):
  German customers pay 19% VAT, EU businesses with a valid VAT id get reverse charge, and
  EU consumers are taxed at their country's rate if the OSS threshold applies. Stefan
  registers Germany (and OSS if needed) in Stripe Tax. Prices are shown **plus VAT**: each Stripe
  price uses `tax_behavior: 'exclusive'`, and the signup copy reads "{{price}} plus VAT". Details to be confirmed with a tax
  advisor.
- **Q3 terms:** the existing terms of service live on the landing page at
  `https://showflow.pro/terms` (the same link `public/trust.json` already publishes). The
  signup checkbox links there. Read on 2026-12-16 (version "Last updated May 15, 2026").
  They cover auto-renewing subscriptions, but five points do not match this design and
  must be updated on the landing page before the signup flag is flipped (wording to be
  checked with a lawyer):
  1. No free trial clause: nothing says the trial lasts 14 days, needs a card, converts
     to a paid subscription unless canceled before it ends, or that one trial is allowed
     per person and workspace.
  2. Cancellation is "by contacting us"; this design cancels self-serve in the Stripe
     Customer Portal. For contracts with consumers in Germany, an online cancel button
     (section 312k BGB) is likely required; the portal can serve as that.
  3. "All payments shall be in Euros" conflicts with USD and EUR prices.
  4. Listed payment methods (PayPal, invoice) do not match card-only Checkout.
  5. No statement of what happens to data after cancellation (12 months, then deletion,
     with warnings at 30 and 7 days).
- **Q6 consumers (Stefan, 2026-12-16): consumers may sign up too**, not only businesses. That
  adds three things, all to be confirmed with Stefan's tax advisor or lawyer (this section is
  based on general knowledge of German consumer law, not legal advice):
  1. **Price display (PAngV).** Consumers must see the full price including VAT. Every place
     that shows a price (landing pricing, `/start`, `/signup/workspace`) shows both:
     "{{net}} per month plus VAT ({{gross}} including 19% German VAT)". Stripe keeps
     `tax_behavior: 'exclusive'`, so businesses with a VAT id still get reverse charge and
     Checkout shows each buyer their own tax line and total (EU consumers outside Germany
     see their own country's rate there). The gross figure is computed from the Stripe
     price in `billing-plan`, not hard-coded.
  2. **Right of withdrawal (Widerrufsrecht, 14 days).** The contract is concluded when
     Checkout completes. Because the trial is free and also lasts 14 days, a consumer who
     withdraws inside the period normally pays nothing: canceling in the Customer Portal
     during the trial ends the subscription before the first charge. Still required:
     - the withdrawal notice (Widerrufsbelehrung) and model withdrawal form in the terms on
       the landing page, linked from `/start`;
     - the notice sent on a durable medium after the contract: a new transactional email
       `trial-started` (sent by `stripe-webhook` when the subscription first reaches
       `trialing`) with the trial end date, the price, the notice and the model form;
     - a second checkbox on `/start` (and on `/signup/workspace` for a signed-in user who
       never ticked it), required, its time stored as `signup_start_now_at`: "I want ShowFlow to start right away,
       before the 14 day withdrawal period ends." (express request to begin the service
       early, section 356 (4) BGB);
     - a withdrawal that arrives by email after a charge (edge case: first charge on the
       last day of the period) is refunded by Stefan in the Stripe dashboard and the
       subscription canceled. No in-app flow for it in v1.
  3. **Cancel button (section 312k BGB).** Already covered: the Customer Portal cancel
     button, reachable from Settings > Billing and from the paused screen.
- **Q7 yearly price (Stefan, 2026-12-16, in the pricing page thread):** the website pricing
  shows a monthly / yearly toggle. So there are two Stripe Prices: `STRIPE_PRICE_ID` (monthly)
  and `STRIPE_PRICE_ID_YEARLY`, each with EUR and USD `currency_options`. The signup carries
  the chosen `interval` ('month' default, or 'year') from `/start?interval=year`, through
  `self-serve-signup` (stored as `signup_interval`) and `/signup/workspace`, to
  `billing-checkout`, which picks the Price. The trial is the same 14 days for both.
  `billing_plan_display` holds both intervals. Switching interval later happens in the
  Customer Portal (enable "switch plans" there); no in-app switcher.
- **Q8 landing-page-style flow (Stefan, 2026-12-16):** "I want our build thread to adapt
  the thread on Design pricing checkout in landing page style." So the build follows that
  design (https://claude.ai/artifact/XmSfwaxFxs5AATMfJGzUL5, landing PR 65): the first
  signup step is the landing page's `/start` (the demo stays at landing `/signup`); the
  pricing section has the monthly / yearly toggle with a "N months free" badge computed
  from the Stripe prices; prices show net plus VAT and the gross figure; both checkboxes sit
  on `/start`; `/signup/workspace` and `/billing/return` take the landing look; the return
  page ends on a "Your trial is on" screen with a button instead of an automatic redirect;
  and we send our own `trial-ending` email on day 12, as the design's timeline promises.
  The design's hard-coded "Shows / Shifts" cards are replaced by `org_kinds` from
  `billing-plan` (the registry rule above).
- **Q5 retention (Stefan, 2026-12-16):** a canceled or unpaid workspace's data is deleted
  12 months after it lapses, with warning emails to its admins at 30 and 7 days before.
  The privacy policy (EN and DE) and `src/lib/trust/facts.ts` state this period.

## Left to the builder

Exact component layout within the UI conventions, slug algorithm, polling interval, file
names within the listed folders, how the entitlement seeding is extracted into a helper,
and whether the cleanup is a new cron or a branch of an existing one.
