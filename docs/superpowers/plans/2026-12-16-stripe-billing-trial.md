# Stripe Billing and 14 Day Trial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A stranger can start a trial from the landing page, create a workspace, put a card into Stripe Checkout and use ShowFlow free for 14 days. After that Stripe charges automatically, and a workspace without a valid subscription is locked rather than deleted.

**Architecture:** First the account and org are created. Then Stripe hosted Checkout collects the card, and a signature-verified webhook writes the subscription state into `org_billing` through one SECURITY DEFINER RPC. A denormalized `organizations.billing_locked` flag and the inlinable `billing_allows(org_id)` SQL function enforce the lock in RLS. The pure function `billingAccess()` drives the UI and is mirrored to the edge runtime. Existing orgs are `billing_mode = 'exempt'` and are never touched.

**Tech Stack:** React 18 + Vite + TS, Tailwind + shadcn primitives, React Query v5, react-i18next (EN + DE), Supabase Postgres (RLS, pgTAP), Deno edge functions (`handle(req, deps)`), `npm:stripe` with `Stripe.createFetchHttpClient()`, Cloudflare Turnstile, Resend via `send-transactional-email`.

**Spec:** `docs/superpowers/specs/2026-12-15-stripe-billing-trial-design.md` (approved by Stefan 2026-12-16; the flow section was updated the same day to the landing-page-style design, spec Q8). Visual design: the signup flow follows https://claude.ai/artifact/XmSfwaxFxs5AATMfJGzUL5 (code: landing PR 65, `src/pages/CheckoutDesign.tsx` on branch `claude/project-thread-eg21wk`); the in-app screens (pill, banners, Settings > Billing, lock screen, login link, Platform console) follow https://claude.ai/artifact/4GSWfAQ2SaXkvnwD5NUuQT. Read the spec and both designs. Where this plan names a value, it is copied from the spec. Where the two differ, the plan's "Review backlog" decisions win: they are later review fixes.

## Global Constraints

- Branch: `claude/project-thread-5h0wv0` (PR 414) for Tasks 1 to 23. Phase F (Tasks 24 and 25) is in stefangth/showflow-pro.landingpage on a new `claude/` branch off `main`, with its own PR. Commits: imperative, lowercase, at most 72 characters.
- Never hand-edit `supabase/migrations/` files that already exist, or `src/integrations/supabase/types.ts`. New migrations are new files named `YYYYMMDDHHMMSS_<name>.sql`. Regenerate the types, then run `npm run sync:mirrors`.
- Every new edge function exports `handle(req, deps)`, uses `_shared/http.ts`, `_shared/auth.ts` and `realDeps()`, and gets a `[functions.<name>]` block in `supabase/config.toml`. Public endpoints use `verify_jwt = false`: `self-serve-signup`, `billing-plan`, `stripe-webhook` and `billing-cleanup` (cron, `X-Cron-Secret`).
- UI: the rules in `docs/ui-conventions.md` and the CLAUDE.md hard rules apply. Use primitives from `src/components/ui`, tokens only, 13px controls, `<Eyebrow>`, `TONES` (amber means waiting, red means risk), `<Metric>` for numbers. Copy goes through `t()` in EN and DE with German in Du-form, uses `{{vocabulary}}` nouns, and has no dashes, no exclamation marks and no emoji.
- The product name in copy is "ShowFlow" (`APP_META.NAME`), never "ShowFlow Pro".
- Trial length is 14 days, from `subscription_data.trial_period_days: 14`. It is defined only in `supabase/functions/_shared/billing.ts`, as `TRIAL_DAYS = 14`.
- The past_due ceiling is 30 days. The System Health flag fires after 21 days.
- Workspace data is deleted 12 months after `lapsed_at`. Warnings go out at 11 months and at 12 months minus 7 days.
- An abandoned `incomplete` org is deleted after 7 days. `stripe_events` rows are purged after 90 days, `signup_throttle` rows after 24 hours, and ledger rows after 3 years.
- The per-IP signup limit is 5 per hour. `billing-sync` is throttled to once per 10 seconds per org. The `stripe_events` lease is 2 minutes.
- Prices are never hard-coded. Display text comes from the `billing_plan_display` app setting (`org_id` null). Prices show both values: "{{net}} per month plus VAT ({{gross}} including 19% German VAT)" (spec Q6).
- Platform settings are `app_settings` rows with `org_id = null`: `self_serve_signup_enabled` (default false), `billing_autocancel_enabled` (default false) and `billing_plan_display`.
- Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID` (monthly), `STRIPE_PRICE_ID_YEARLY` (spec Q7), `TURNSTILE_SECRET_KEY`, `SIGNUP_TURNSTILE_HOSTNAME`, `BILLING_HASH_SALT`. Public, in the **landing page** environment: `VITE_TURNSTILE_SITE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_URL`. There is no `VITE_` Stripe key and the app needs no Turnstile key.
- The signup form is on the landing page (`/start`). App `/signup` only redirects there. The magic link always points at the app origin (`appUrl(deps.env)`), never at the request's origin.
- Signup copy (EN) is taken verbatim from `CheckoutDesign.tsx`, except the hard-coded "Shows / Shifts" cards, which come from `org_kinds` (`ORG_KINDS` / `ORG_KIND_LABELS`) instead.
- Tests import the real module. Use `src/test/supabaseFake.ts` and `makeFakeDeps()`, never `vi.mock` of the client and never `as any`.

## Review Focus

These five conditions are implied by the spec but no feature test naturally hits them. Each has a test added to the task that owns the code.

1. **An existing or provisioned org must never lock.** A pre-existing org with no `org_billing` row, and an org flipped to `stripe` with no row, both stay `full`. Covered by Task 4 (pgTAP) and Task 7 (truth table).
2. **The 30 day past_due ceiling passes with no event.** `billing_allows` and `billingAccess` both turn locked at day 30 with no webhook, and the client learns about it within one refetch interval. Covered by Task 4, Task 7 and Task 18 (backlog 78).
3. **Concurrent Checkouts by the same user.** A second `trialing` subscription never grants access: the ledger insert and the cancel happen inside the same handler before the state is written. Covered by Task 14 (backlog 74).
4. **A second browser tab renames the unpaid workspace mid-Checkout.** `self_serve_create_org` refuses the rename while that org has an open Checkout session (`409 checkout_in_progress`). Covered by Task 5 and Task 12 (backlog 80).
5. **A forged `x-forwarded-for` header.** The per-IP limit keys on the gateway-appended hop, not on a value the client can set. If that hop can't be identified, the limit is off and Turnstile alone gates. Covered by Task 11 (backlog 75).

## Review backlog decisions folded in

These come from `/mnt/project-files/billing/spec-review-backlog.md`. They refine the spec, and each one names the task where it lands.

- 71: members don't read `org_billing` directly. Admins read the row, and every member uses the RPC `org_billing_status(p_org)` (Task 1).
- 72: the data model includes `lapsed_at`, `deletion_warned_30_at`, `deletion_warned_7_at`, `organizations.billing_locked` and `organizations.billing_past_due_since` (Tasks 1 and 3).
- 73: a `BEFORE UPDATE` guard trigger on `organizations` blocks non-service-role changes to `billing_mode`, `billing_locked` and `billing_past_due_since` unless the caller is a super-admin (Task 1).
- 69: `billing_allows` is `LANGUAGE sql STABLE` so the planner inlines it (Task 4).
- 61 and 67: email normalization and card fingerprints. Every address is lowercased and trimmed, and `+tag` is stripped. Gmail and Googlemail addresses also lose their dots. The webhook stores `card_fingerprint_hash` in the ledger and treats a repeat fingerprint as a used trial (Tasks 7 and 14).
- 66: the signup-confirm email never renders the submitted org name. The 1 to 80 character limits are checked at signup too. Metadata is written only when it is absent (Task 11).
- 35: the status name `incomplete` stays (renaming it was considered and dropped, to keep the spec's naming). The UI label is "Waiting for card".
- 38: the confirmation link goes to `/auth/callback`, which needs a click on a "Continue" button before the token is used, so mail scanners can't consume it (Task 17).
- 76: retention, Stripe and Cloudflare ship together in the privacy policy EN and DE, the trust facts and the terms (Task 23).
- 79: `BILLING_HASH_SALT` backup location is documented in `docs/runbooks/billing.md` (Task 23).
- 81: Help items, the "No mini." statement and the subprocessors are covered in Task 23.

## File Structure

**Database** (`supabase/migrations/`, new files)
- `…_billing_core.sql`: organizations columns, `org_billing`, its guard trigger, RLS, and `org_billing_status`.
- `…_billing_ledgers.sql`: `billing_trial_ledger`, `stripe_events`, `signup_throttle`, and the claim and complete RPCs.
- `…_billing_state.sql`: `apply_subscription_state` and the `billing_locked` sync trigger.
- `…_billing_allows.sql`: `billing_allows`, the policy rewrite on every tenant table, and the storage bucket policy.
- `…_billing_org_lifecycle.sql`: `self_serve_create_org`, `delete_abandoned_signup_org`, `delete_lapsed_org`, and the cron entry for `billing-cleanup`.
- `supabase/tests/billing_*.test.sql`: pgTAP, one file per migration.

**Shared logic**
- `src/lib/billing.ts`: `billingAccess`, `trialEligible`, `normalizeEmailForLedger` and `TRIAL_DAYS`. This is the source of a block mirrored into `supabase/functions/_shared/billing.ts`.
- `supabase/functions/_shared/stripe.ts`: the Stripe client factory and the `StripeLike` interface for fakes.
- `supabase/functions/_shared/orgSeed.ts`: entitlement and booking-flow seeding, extracted from `provision-org`.
- `supabase/functions/_shared/turnstile.ts`: `verifyTurnstile`.
- Modified: `_shared/deps.ts` (adds `stripe`), `_shared/testing.ts` (adds `fakeStripe`), `_shared/auth.ts` (402), `_shared/entitlements.ts` (402), `_shared/settings.ts` (`includeLocked`).

**Edge functions** (`supabase/functions/<name>/index.ts` and `index.test.ts`)
- `billing-plan`, `billing-admin`, `self-serve-signup`, `billing-checkout`, `billing-portal`, `billing-sync`, `stripe-webhook`, `billing-cleanup`.
- Email templates in `_shared/transactional-email-templates/`: `signup-confirm.tsx`, `trial-started.tsx`, `trial-ending.tsx`, `workspace-deletion-warning.tsx` and `trial-already-used.tsx`, all registered in `registry.ts`.

**Frontend**
- `src/data/billing.ts` and `src/hooks/useBilling.ts`.
- Pages: `SignupRedirect.tsx` (app `/signup` to landing `/start`), `SignupWorkspacePage.tsx`, `BillingReturnPage.tsx` and `BillingLockedScreen.tsx`.
- `src/components/signup/`: `SignupShell.tsx` (the landing look: mini header with wordmark and step label, split or centered body) and `OrgKindCards.tsx` (radio cards over `ORG_KINDS`).
- `src/components/billing/`: `TrialPill.tsx`, `BillingBanner.tsx` and `PriceLine.tsx`.
- `src/components/settings/billing/BillingTab.tsx`.
- Modified: `ProtectedRoute.tsx`, `AppLayout.tsx`, `SettingsPage.tsx`, `LoginPage.tsx`, `NoOrgScreen.tsx`, `OrgSwitcher.tsx`, `OrganizationsTab.tsx`, `EditOrgDialog.tsx`, `App.tsx`, `app.config.ts`, `realtimeInvalidations.ts`, `src/index.css` and `tailwind.config.ts` (signup ground and glow tokens), `src/i18n/locales/{en,de}/billing.json` and `src/i18n/terms.ts`.

**Landing page** (stefangth/showflow-pro.landingpage, Phase F)
- `src/lib/billingPlan.ts` (fetch and types), `src/sections/showcase/Pricing.tsx`, `src/components/IntervalToggle.tsx`, `src/pages/Start.tsx`, and the trial and demo pair in the header, hero and `FinalCTAShowcase`.
- Removed: `src/pages/CheckoutDesign.tsx` and its `/design/checkout` route.

---

## Phase A: Database

### Task 1: Billing core schema

**Files:**
- Create: `supabase/migrations/20261217100000_billing_core.sql`
- Test: `supabase/tests/billing_core.test.sql`

**Interfaces:**
- Produces the following:
  - New columns on `organizations`:
    - `billing_mode text not null default 'exempt' check (billing_mode in ('exempt','stripe'))`
    - `billing_locked boolean not null default false`
    - `billing_past_due_since timestamptz`
    - the check `organizations_billing_exempt_for_demo_sample`: `billing_mode = 'exempt' or (not is_demo and sample_kind is null)`
  - The table `org_billing`, with the columns from the spec's data model table plus:
    - `lapsed_at timestamptz`
    - `deletion_warned_30_at timestamptz`
    - `deletion_warned_7_at timestamptz`
    - `trial_ending_sent_at timestamptz` (day 12 email, one per subscription; `apply_subscription_state` clears it when a new subscription id links)
    - unique partial index `org_billing_one_incomplete_per_user on (created_by) where status = 'incomplete'`
  - The RPC `org_billing_status(p_org uuid) returns table(status text, trial_end timestamptz, cancel_at_period_end boolean, past_due_since timestamptz, action_needed boolean)`, SECURITY DEFINER, callable by any member (`is_org_member`).

- [ ] **Step 1: Write the failing pgTAP test.** Its assertions:
  - `has_column('organizations','billing_mode')`.
  - Every existing seed org has `billing_mode = 'exempt'`.
  - Inserting an org with `is_demo = true, billing_mode = 'stripe'` throws `23514`.
  - Admin A reads their org's `org_billing` row.
  - A producer in org A gets 0 rows from `org_billing` but 1 row from `org_billing_status(A)`.
  - A member of org B gets 0 rows for A from both.
  - An `authenticated` insert or update on `org_billing` is denied.
  - An org admin running `update organizations set billing_mode = 'exempt'` (and the same for `billing_locked` and `billing_past_due_since`) throws `42501`, while the same update as the service role succeeds.
  - The `zz_sample_readonly_guard` trigger exists on `org_billing`.
- [ ] **Step 2: Run `supabase test db` and confirm the new file fails.**
- [ ] **Step 3: Write the migration.**
  - Use the org-isolation template for RLS: a select policy for `has_org_role(auth.uid(), org_id, 'admin') or is_super_admin(auth.uid())`, no write policies, the RESTRICTIVE `org_isolation` policy, `zz_sample_readonly_guard` and `update_updated_at_column()`.
  - The guard trigger `guard_org_billing_columns()` raises `42501` when any of the three columns changes, unless `auth.role() = 'service_role'` or `is_super_admin(auth.uid())`.
- [ ] **Step 4: Run `supabase test db`. Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add org billing core schema"`.

### Task 2: Ledger, event log and throttle tables

**Files:**
- Create: `supabase/migrations/20261217100100_billing_ledgers.sql`
- Test: `supabase/tests/billing_ledgers.test.sql`

**Interfaces:**
- Produces three tables:
  - `billing_trial_ledger(user_id uuid primary key, email_hash text unique not null, card_fingerprint_hash text unique, trial_started_at timestamptz not null default now())`
  - `stripe_events(id text primary key, type text not null, received_at timestamptz not null default now(), processing_started_at timestamptz, processed_at timestamptz, org_id uuid)`
  - `signup_throttle(ip_hash text not null, at timestamptz not null default now())`, with an index on `(ip_hash, at)`.
  - All three are service role only, with RLS enabled and no client policies.
- Produces two RPCs, both granted to `service_role` only:
  - `claim_stripe_event(p_id text, p_type text) returns text`, which returns `'done' | 'busy' | 'claimed'`.
  - `complete_stripe_event(p_id text, p_org uuid) returns void`.

- [ ] **Step 1: Write the failing pgTAP test.** Its assertions:
  - The first `claim_stripe_event('evt_1','x')` returns `claimed` and a second returns `busy`.
  - After updating `processing_started_at` to `now() - interval '3 minutes'` a claim returns `claimed`.
  - After `complete_stripe_event` a claim returns `done`.
  - `authenticated` cannot select from any of the three tables or execute either RPC.
- [ ] **Step 2: Run the test. Expect a FAIL.**
- [ ] **Step 3: Write the migration.** The claim is a single `insert … on conflict (id) do update … where processed_at is null and (processing_started_at is null or processing_started_at < now() - interval '2 minutes') returning`, then a re-read to tell `done` and `busy` apart.
- [ ] **Step 4: Run the test. Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add billing ledger, stripe event log and signup throttle"`.

### Task 3: Subscription state RPC and lock flag sync

**Files:**
- Create: `supabase/migrations/20261217100200_billing_state.sql`
- Test: `supabase/tests/billing_state.test.sql`

**Interfaces:**
- Consumes `org_billing` and `organizations` from Task 1.
- Produces `apply_subscription_state(p_org uuid, p_status text, p_subscription_id text, p_trial_end timestamptz, p_current_period_end timestamptz, p_cancel_at_period_end boolean, p_price_id text, p_action_url text) returns void`. It is SECURITY DEFINER, granted to `service_role`, and does the following:
  - Locks the old row with `for update`.
  - Sets `past_due_since` on entering `past_due` and clears it on leaving.
  - Sets `lapsed_at` on entering `canceled`, `unpaid` or `incomplete_expired`, and clears it (along with both `deletion_warned_*`) on entering `trialing` or `active`.
  - Sets `had_subscription = true` whenever `p_subscription_id` is not null, and never clears it.
- Produces the trigger `sync_org_billing_lock()` on `org_billing` (insert and update) and on `organizations` (update of `billing_mode`). It writes `organizations.billing_locked` using the same table as `billingAccess`, minus the time ceiling, and copies `past_due_since` to `organizations.billing_past_due_since`.

- [ ] **Step 1: Write the failing pgTAP test.** It covers:
  - `incomplete` → locked true.
  - `trialing` → false.
  - `past_due`: `past_due_since` is set and copied to organizations, and locked stays false.
  - A second `past_due` call keeps the original `past_due_since`.
  - `active` clears it.
  - `canceled`: `lapsed_at` is set and locked is true.
  - `trialing` again clears `lapsed_at`.
  - `had_subscription` stays true after an update with `p_subscription_id = null`.
  - Flipping `billing_mode` to `exempt` makes locked false.
  - An org with `billing_mode = 'stripe'` and no row has locked false.
- [ ] **Step 2: Run the test. Expect a FAIL.**
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run the test. Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add subscription state rpc and billing lock sync"`.

### Task 4: `billing_allows` in every tenant policy

**Files:**
- Create: `supabase/migrations/20261217100300_billing_allows.sql`
- Test: `supabase/tests/billing_allows.test.sql` and `supabase/tests/billing_allows_guard.test.sql`

**Interfaces:**
- Produces `billing_allows(p_org uuid) returns boolean`, written as `LANGUAGE sql STABLE`. Its body is `select coalesce((select not o.billing_locked and (o.billing_past_due_since is null or o.billing_past_due_since > now() - interval '30 days') from organizations o where o.id = p_org), true)`.
- The `org_isolation` RESTRICTIVE policy of every table that has `org_id` is recreated as `<existing expression> and (is_super_admin(auth.uid()) or billing_allows(org_id))`. The exceptions are `organizations`, `org_memberships`, `org_billing`, `profiles` and `notifications`.
- The `hire-orders` storage bucket select policy for producers and admins gets the same `billing_allows` term, while the linked-artist branch stays unchanged.

- [ ] **Step 1: Write the failing pgTAP test.** Its assertions:
  - The admin of a locked org (`incomplete`) reads 0 rows from `shows`, `bookings` and `artists`, and an insert into `shows` is denied.
  - A `trialing` org reads all of them.
  - An exempt org with no billing row reads all of them (Review Focus 1).
  - A `past_due` org with `billing_past_due_since = now() - interval '29 days'` reads, and at `31 days` reads 0 (Review Focus 2).
  - A super-admin reads a locked org.
  - The locked org's admin still reads `organizations`, `org_memberships`, `org_billing`, `profiles` and `notifications`.
  - `expire_soft_bookings()` still cancels an overdue offer in a locked org.
- [ ] **Step 2: Write the guard test**, modeled on `sample_readonly_guard.test.sql`. Every `public` table with an `org_id` column, minus the five exclusions, has a policy whose `qual` contains `billing_allows`.
- [ ] **Step 3: Run both tests. Expect a FAIL.**
- [ ] **Step 4: Write the migration.** Loop over `pg_policies where policyname = 'org_isolation'`, read `qual`, and recreate the policy with the extra term. Use the same `format()` pattern as `20260603120200_org_isolation_rls.sql`.
- [ ] **Step 5: Run both tests. Expect a PASS.** Then run the EXPLAIN check. Seed a 5k-booking org with `supabase/tests/db/` helpers and run `explain analyze select * from bookings where org_id = $1` before and after. The regression must be under 5%, and the same check applies to `show_dates` and to `artists` joined to `bookings`. Paste the numbers into the PR description.
- [ ] **Step 6: Commit** with `git commit -m "enforce billing lock in tenant rls"`.

### Task 5: Org lifecycle RPCs and cleanup cron

**Files:**
- Create: `supabase/migrations/20261217100400_billing_org_lifecycle.sql`
- Test: `supabase/tests/billing_org_lifecycle.test.sql`

**Interfaces:**
- Produces three RPCs, all granted to `service_role` only:
  - `self_serve_create_org(p_user uuid, p_name text, p_kind text) returns uuid`
  - `delete_abandoned_signup_org(p_org uuid) returns boolean`
  - `delete_lapsed_org(p_org uuid) returns boolean`
- `self_serve_create_org` behaves as follows:
  - It raises `signup_disabled` when `app_settings('self_serve_signup_enabled')` is not true.
  - It raises `email_unconfirmed` when `auth.users.email_confirmed_at` is null.
  - It raises `invalid_input` when the length of `p_name` is outside 1 to 80, or `p_kind` is not in `('production','staffing')`. That list comes from `ORG_KINDS`, and a pgTAP test pins the two to the same list.
  - It returns the existing `incomplete` org renamed. **But** if `org_billing.checkout_open_until > now()` it raises `checkout_in_progress` (Review Focus 4). This task adds the column `checkout_open_until timestamptz` to `org_billing`, and Task 12 sets it.
  - Otherwise it creates the org (`billing_mode = 'stripe'`, a unique slug), the admin membership and the `org_billing` row with status `incomplete`.
- A pg_cron job `billing-cleanup-nightly` runs at `17 3 * * *` UTC and posts to `billing-cleanup` with the cron secret. Follow the pattern in `20261203120500_sample_reseed_cron.sql`.

- [ ] **Step 1: Write the failing pgTAP test.**
  - `self_serve_create_org` covers each refusal: flag off, unconfirmed, name of length 0 or 81, unknown kind, and `checkout_in_progress`.
  - A second call returns the same org id with the new name.
  - The created org has `billing_mode = 'stripe'`, an admin membership and status `incomplete`.
  - `delete_abandoned_signup_org` refuses each case: an exempt org, a status other than `incomplete`, an org younger than 7 days, two members, an org with a show, and a linked subscription. It deletes in the valid case.
  - `delete_lapsed_org` refuses unless the org is `stripe`, `lapsed_at` is at least 12 months old, the status is still lapsed and both warnings are stamped.
- [ ] **Step 2: Run the test. Expect a FAIL.**
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run the test. Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add self-serve org lifecycle rpcs and cleanup cron"`.

### Task 6: Regenerate types and mirrors

**Files:**
- Modify: `src/integrations/supabase/types.ts` (generated), `supabase/functions/_shared/database.types.ts` (generated) and `supabase/functions/_shared/rows.ts`.

- [ ] **Step 1: Run `npm run local:reset`, then `supabase gen types typescript --local > src/integrations/supabase/types.ts`, then `npm run sync:mirrors`.**
- [ ] **Step 2: Add the widened args types for nullable RPC args to `rows.ts`.** These are `ApplySubscriptionStateArgs` (with nullable `p_subscription_id`, `p_trial_end`, `p_current_period_end`, `p_price_id` and `p_action_url`) and `CompleteStripeEventArgs` (with nullable `p_org`).
- [ ] **Step 3: Run `npm run sync:mirrors:check`, `npx tsc -p tsconfig.app.json --noEmit` and `npx vitest run scripts/generatedTypes.test.ts`. Expect all to PASS.**
- [ ] **Step 4: Commit** with `git commit -m "regenerate types for billing schema"`.

## Phase B: Shared logic

### Task 7: `billingAccess` and ledger helpers

**Files:**
- Create: `src/lib/billing.ts` and `src/lib/billing.test.ts`
- Modify: `scripts/mirrors.manifest.json`, adding a block-mode entry from `src/lib/billing.ts` to `supabase/functions/_shared/billing.ts`.
- Create: `supabase/functions/_shared/billing.ts` (the mirror target, plus edge-only `hashForLedger`).

**Interfaces:**
- Produces the following, all inside the mirrored block:
  - `export const TRIAL_DAYS = 14`
  - `export const PAST_DUE_CEILING_DAYS = 30`
  - `export type BillingStatus = 'incomplete'|'trialing'|'active'|'past_due'|'unpaid'|'canceled'|'incomplete_expired'|'paused'`
  - `export interface BillingOrg { billing_mode: 'exempt'|'stripe'; is_demo: boolean; sample_kind: string|null }`
  - `export interface BillingRow { status: BillingStatus; trial_end: string|null; past_due_since: string|null; action_needed: boolean }`
  - `export type BillingNotice = 'add_card'|'trial'|'past_due'|'confirm_payment'|null`
  - `export function billingAccess(org: BillingOrg, row: BillingRow|null, now: Date): { access: 'full'|'locked'; notice: BillingNotice; reason: 'incomplete'|'ended'|'past_due_ceiling'|null }`
  - `export function normalizeEmailForLedger(email: string): string`
  - `export function trialEligible(input: { ledgerHasUser: boolean; ledgerHasEmail: boolean; ledgerHasFingerprint?: boolean; orgHadSubscription: boolean }): boolean`
- Produces `hashForLedger(value: string, salt: string): Promise<string>` (SHA-256 hex) in the edge file only, outside the block.

- [ ] **Step 1: Write the failing tests.** Use a `describe.each` truth table that copies every row of the spec's access table, plus these cases:
  - `exempt` and demo and sample → `full`, `null`.
  - `stripe` with a `null` row → `full`, `'add_card'` (Review Focus 1).
  - `trialing` → `full`, `'trial'`.
  - `past_due` 29 days ago → `full`, `'past_due'`.
  - `past_due` 30 days and 1 minute ago → `locked`, `'past_due_ceiling'` (Review Focus 2).
  - `action_needed` → `'confirm_payment'`.
  - `incomplete` → `locked`, `'incomplete'`.
  - `canceled`, `unpaid`, `incomplete_expired` and `paused` → `locked`, `'ended'`.
  - `normalizeEmailForLedger(' A.B+x@GoogleMail.com ')` returns `'ab@googlemail.com'`.
  - `normalizeEmailForLedger('a.b+x@example.com')` returns `'a.b@example.com'`.
  - `trialEligible` is false if any of the four flags is true.
- [ ] **Step 2: Run `npx vitest run src/lib/billing.test.ts`. Expect a FAIL.**
- [ ] **Step 3: Implement the functions, add the manifest entry and run `npm run sync:mirrors`.**
- [ ] **Step 4: Run the vitest file, `npm run sync:mirrors:check`, and `deno test supabase/functions/_shared/billing.test.ts` (a Deno test for `hashForLedger` with a known vector). Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add billing access rule and ledger helpers"`.

### Task 8: Stripe client in Deps

**Files:**
- Create: `supabase/functions/_shared/stripe.ts`
- Modify: `supabase/functions/_shared/deps.ts` and `supabase/functions/_shared/testing.ts`
- Test: `supabase/functions/_shared/stripe.test.ts`

**Interfaces:**
- Produces `export interface StripeLike`. It is the narrow subset used by Tasks 10 to 15:
  - `customers.create/retrieve/del`
  - `checkout.sessions.create/list/expire`
  - `billingPortal.sessions.create`
  - `subscriptions.retrieve/list/update/cancel`
  - `prices.retrieve` (with `expand: ['currency_options']`)
  - `paymentMethods.retrieve`
  - `webhooks.constructEventAsync`
- Produces `export function createStripe(secretKey: string): StripeLike` (`npm:stripe` with `Stripe.createFetchHttpClient()`) and `export const cryptoProvider = Stripe.createSubtleCryptoProvider()`.
- `Deps` gains `stripe: () => StripeLike`, which is lazy, so functions that never use Stripe don't need the secret.
- `testing.ts` gains `fakeStripe(overrides?: Partial<…>): StripeLike & { calls: Array<{ path: string; args: unknown[] }> }` and a `makeFakeDeps({ stripe })` option.

- [ ] **Step 1: Write the failing test.** `fakeStripe().checkout.sessions.create({…})` records `{ path: 'checkout.sessions.create' }`. `makeFakeDeps({ stripe: fakeStripe() }).stripe()` returns it.
- [ ] **Step 2: Run `deno test --allow-all supabase/functions/_shared/stripe.test.ts`. Expect a FAIL.**
- [ ] **Step 3: Implement it.** Look up the current `npm:stripe` Deno usage in Context7 before writing it, and pin the major version.
- [ ] **Step 4: Run the test and `deno check --node-modules-dir=none supabase/functions/_shared/stripe.ts`. Expect a PASS.**
- [ ] **Step 5: Commit** with `git commit -m "add stripe client to edge deps"`.

### Task 9: 402 for locked orgs, background work

**Files:**
- Modify: `supabase/functions/_shared/auth.ts`, `_shared/entitlements.ts`, `_shared/settings.ts` and `expire-offers/index.ts`.
- Test: `_shared/auth.test.ts`, `_shared/settings.test.ts`, and a new `supabase/functions/_shared/billingGate.test.ts`.

**Interfaces:**
- `requireOrgRole(deps, req, orgId, roles, opts?: { allowLocked?: boolean })` returns `{ ok:false, response: json({ error: 'billing_locked' }, 402) }` for a locked org. The check reads `billing_allows` through `deps.admin.rpc('billing_allows', { p_org })`. Super-admins and `allowLocked` pass.
- `requireFeature(deps, orgId, feature, opts?: { allowLocked?: boolean })` gets the same 402.
- The signature becomes `getActiveOrgs(admin, opts?: { includeLocked?: boolean })`. When `includeLocked` is not set it also filters with `.or('billing_locked.eq.false')` and the ceiling. Implement this as an RPC `active_org_ids(p_include_locked boolean)` added to Task 4's migration, so the SQL predicate is literally `billing_allows`.
- `expire-offers` calls `getActiveOrgs(admin, { includeLocked: true })`.
- `export const BILLING_ALLOWLIST = ['billing-checkout','billing-portal','billing-sync','billing-plan','billing-admin','stripe-webhook','billing-cleanup','self-serve-signup','delete-my-account']` lives in `_shared/billing.ts`, outside the mirrored block.

- [ ] **Step 1: Write the failing tests.**
  - `requireOrgRole` for a locked org returns 402 `billing_locked`. It passes with `allowLocked`, and a super-admin on a locked org passes.
  - `getActiveOrgs` without options excludes a locked org, and `{ includeLocked: true }` includes it.
  - `billingGate.test.ts` reads every `supabase/functions/*/index.ts`. For each one that contains `org_id`, it asserts that the file calls `requireOrgRole` or `requireFeature`, or that its folder name is in `BILLING_ALLOWLIST`, or that it is listed with a reason in an inline `EXEMPT` map (cron-only functions that iterate `getActiveOrgs`).
- [ ] **Step 2: Run `deno test --allow-all supabase/functions/_shared/`. Expect a FAIL.**
- [ ] **Step 3: Implement the changes.**
- [ ] **Step 4: Run the full Deno suite, `deno test --allow-all supabase/functions/`. Expect a PASS** (existing callers are unaffected because their test orgs are exempt).
- [ ] **Step 5: Commit** with `git commit -m "return 402 for billing-locked orgs at the edge"`.

## Phase C: Edge functions

Each function task follows the same five steps: write the failing `index.test.ts` with `makeFakeDeps`, run it to see it fail, implement `handle`, run it to see it pass, then commit. Add the `config.toml` block and the system-map entry in the same task. The tests listed are the required assertions.

### Task 10: `billing-plan` and `billing-admin`

**Files:** `supabase/functions/billing-plan/{index,index.test}.ts`, `supabase/functions/billing-admin/{index,index.test}.ts` and `supabase/config.toml`.

**Interfaces:**
- `billing-plan` (GET `?lang=en|de`, public, called by the landing page and the app) returns `{ display: { month: PriceDisplay; year: YearDisplay | null } | null, trial_days: 14, trial_end_if_today: string, signup_enabled: boolean, org_kinds: { kind: OrgKind; title: string; desc: string }[] }` where `PriceDisplay = { net: string; gross: string; currency: string; monthly_equivalent_net: string }` and `YearDisplay = PriceDisplay & { months_free: number }`. `months_free = round((12 × monthly net − yearly net) ÷ monthly net)` feeds the landing badge "N months free". `org_kinds` maps `ORG_KINDS` through `ORG_KIND_LABELS[kind][lang]` from `_shared/orgKind.ts`. Strings are formatted for `lang`. The `display` comes from the `billing_plan_display` app setting, and Stripe is never called. Responses carry `Cache-Control: public, max-age=300`.
- `billing-admin` (POST, `requireSuperAdmin`) takes a body `{ action: 'refresh_plan' } | { action: 'set_mode'; org_id: string; mode: 'exempt'|'stripe' } | { action: 'cancel_at_period_end'; org_id: string } | { action: 'resync'; org_id: string } | { action: 'cancel_now'; org_id: string }`.
  - `refresh_plan` reads `STRIPE_PRICE_ID` and `STRIPE_PRICE_ID_YEARLY` (if set) with `currency_options` and writes `billing_plan_display` for both intervals. Gross is net × 1.19, rounded to cents; it is a display figure only, labelled "including 19% German VAT".
  - `set_mode` to `exempt` on an org with a live subscription also sets `cancel_at_period_end`.
  - Every action writes `platform_audit_log`.
  - `resync` shares `syncOrgFromStripe` with Task 13.

**Tests:**
- `billing-plan` returns `display: null` when the setting is absent. It never touches `deps.stripe`: the fake throws if it is called.
- `org_kinds` has one entry per `ORG_KINDS` entry, with the German title for `lang=de`.
- Monthly 29.00 and yearly 290.00 give `months_free: 2`; yearly 348.00 gives `months_free: 0`.
- An OPTIONS request from origin `https://showflow.pro` gets the CORS preflight.
- `refresh_plan` writes `month: { net: '29.00', gross: '34.51', currency: 'eur' }` for a fake price of 2900 EUR cents, and `year: null` when `STRIPE_PRICE_ID_YEARLY` is unset.
- `set_mode` refuses `stripe` for a demo org with 400 `exempt_required`.
- `exempt` on a live org calls `subscriptions.update(…, { cancel_at_period_end: true })` and writes the audit row.
- A non-super-admin gets 403.

- [ ] Steps 1 to 5 as above. Commit with `"add billing-plan and billing-admin functions"`.

### Task 11: `self-serve-signup` and the confirm email

**Files:**
- `supabase/functions/self-serve-signup/{index,index.test}.ts`
- `_shared/turnstile.ts` and its test
- `_shared/transactional-email-templates/signup-confirm.tsx`, plus the `registry.ts` entry
- `config.toml`

**Interfaces:**
- POST (cross-origin from the landing page's `/start`) takes `{ name: string; email: string; org_name: string; org_kind: OrgKind; interval?: 'month'|'year'; turnstile_token: string; accept_terms: true; start_now: true; lang: 'en'|'de' }`. There is no origin field: links always use `appUrl(deps.env)`.
- Responses:
  - 400 `invalid_input`: names outside 1 to 80 characters, a bad email, an unknown kind, or `accept_terms`/`start_now` not true.
  - 400 `bot_check_failed`.
  - 403 `signup_disabled`.
  - Otherwise always 200 `{ ok: true }`.
- `verifyTurnstile(deps, token, ip): Promise<boolean>` posts to `https://challenges.cloudflare.com/turnstile/v0/siteverify` through `deps.fetch`, and returns true only when `success` is true and `hostname` equals `SIGNUP_TURNSTILE_HOSTNAME`.
- `clientIp(req): string | null` (exported for tests) returns the **last** entry of `x-forwarded-for` only when `deps.env('SIGNUP_TRUST_XFF') === 'last'`, and `null` otherwise. When it is `null`, the per-IP limit is skipped and Turnstile alone gates (Review Focus 5). The builder confirms the gateway's hop order on a deployed preview and documents it in `docs/runbooks/billing.md`.
- Work after the response runs in `EdgeRuntime.waitUntil`, injected as `deps.waitUntil` (add it to `Deps`; the fake runs the promise inline and exposes it).
- `signup-confirm` template data is `{ confirm_url: string }` only. It contains no org name (backlog 66).

**Tests:**
- A flag that is off gives 403.
- A bad Turnstile result gives 400 `bot_check_failed`.
- A tripped `claim_login_link_slot` gives 200 and sends no email.
- A new email creates the user with no password. Its metadata is `{ full_name, signup_org_name, signup_org_kind, signup_lang, signup_interval, signup_start_now_at }`, and it sends `signup-confirm` with a `confirm_url` that starts with the `APP_URL` origin and contains `/auth/callback?redirect=%2Fsignup%2Fworkspace`, even when the request's `Origin` is `https://showflow.pro`.
- A Turnstile result for another hostname gives 400 `bot_check_failed`.
- An unconfirmed existing user that already has metadata keeps the old metadata (backlog 66).
- An unconfirmed user with a pending `org_invitations` row gets the magic link only, and the metadata is unchanged.
- A confirmed user gets a magic link to `/signup/workspace`.
- Every 200 branch returns a byte-identical body.
- The 6th request in an hour from the same IP, with `SIGNUP_TRUST_XFF=last`, gives 200 and sends no email.
- With the env var unset, a forged `x-forwarded-for` has no effect on the limit.

- [ ] Steps 1 to 5. Commit with `"add self-serve signup endpoint and confirm email"`.

### Task 12: `billing-checkout`

**Files:**
- `supabase/functions/billing-checkout/{index,index.test}.ts`
- `_shared/orgSeed.ts` and its test
- Modify `supabase/functions/provision-org/index.ts` to use `orgSeed`.
- `config.toml`

**Interfaces:**
- `seedNewOrg(deps: Deps, orgId: string, opts: { allModules: boolean }): Promise<void>` is extracted from `provision-org`. `provision-org`'s existing tests must still pass unchanged.
- POST takes `{ org_id?: string; org_name?: string; org_kind?: OrgKind; interval?: 'month'|'year'; app_origin: string; lang: 'en'|'de' }` and returns `{ url: string }`. `interval` defaults to `'month'` and picks `STRIPE_PRICE_ID` or `STRIPE_PRICE_ID_YEARLY`; `'year'` with no yearly price set returns 400 `interval_unavailable`.
- Errors:
  - 400 `invalid_input`
  - 403 `email_unconfirmed` or `signup_disabled` (mapped from the RPC exceptions)
  - 409 `already_subscribed`
  - 409 `checkout_in_progress`
- Before creating the session it sets `org_billing.checkout_open_until = now() + interval '30 minutes'`, and clears that on a Stripe error.
- The session parameters are exactly the spec's:
  - `automatic_tax: { enabled: true }`
  - `customer_update: { address: 'auto', name: 'auto' }`
  - `consent_collection` is not used: the consent checkboxes are on our `/signup` page.
  - `success_url = {origin}/billing/return?session_id={CHECKOUT_SESSION_ID}`
  - `cancel_url = {origin}/signup/workspace`
- Trial eligibility uses `trialEligible` from Task 7 with the ledger looked up by `user_id` and by `hashForLedger(normalizeEmailForLedger(email), BILLING_HASH_SALT)`.

**Tests:**
- No `org_id`: calls `self_serve_create_org`, then `seedNewOrg` with `allModules: true`, then `customers.create` with metadata `org_id`, then `checkout.sessions.create` with `subscription_data.trial_period_days: 14`.
- `interval: 'year'` uses the yearly price id and still gets `trial_period_days: 14`. `interval: 'year'` without the env var gives 400 `interval_unavailable`.
- A user in the ledger gets no `trial_period_days`.
- An org with `had_subscription` gets no trial.
- `org_id` on a `trialing` org returns 409 `already_subscribed`.
- Open sessions older than 30 seconds are expired, and newer ones are kept.
- An RPC `checkout_in_progress` maps to 409 (Review Focus 4).
- An `app_origin` that is not allowed gives 400.
- A non-admin with `org_id` gets 403.

- [ ] Steps 1 to 5. Commit with `"add billing-checkout and shared org seeding"`.

### Task 13: `billing-portal` and `billing-sync`

**Files:** `supabase/functions/billing-portal/…`, `supabase/functions/billing-sync/…`, `_shared/billingSync.ts` and its test, and `config.toml`.

**Interfaces:**
- `syncOrgFromStripe(deps: Deps, orgId: string): Promise<BillingStatus>` lists the customer's subscriptions, picks the newest live one (or the newest of any status), and calls `apply_subscription_state`. Task 10 (`resync`) and Task 14 use it too.
- `billing-portal` POST takes `{ org_id, app_origin }` and returns `{ url }`. Its `return_url` is `{origin}/settings?tab=billing`. It calls `requireOrgRole(…, ['admin'], { allowLocked: true })`.
- `billing-sync` POST takes `{ org_id }` and returns `{ status }`, or 429 `too_soon` (using the conditional update from the spec), with `allowLocked`.

**Tests:**
- The portal returns the fake URL, and its `return_url` ends in `/settings?tab=billing`.
- A locked org's admin still gets a URL.
- Sync calls `apply_subscription_state` with the fake subscription's fields.
- A second sync within 10 seconds gets 429.
- A customer with no subscriptions stays `incomplete`.

- [ ] Steps 1 to 5. Commit with `"add billing portal and sync functions"`.

### Task 14: `stripe-webhook`

**Files:**
- `supabase/functions/stripe-webhook/{index,index.test}.ts`
- The templates `trial-started.tsx`, `trial-ending.tsx` and `trial-already-used.tsx`, plus their registry entries
- `config.toml`
- The `docs/system-map.md` and `src/data/systemMap.ts` entries

**Interfaces:**
- Consumes `claim_stripe_event`, `complete_stripe_event`, `syncOrgFromStripe`, `apply_subscription_state` and `hashForLedger`.
- The order of operations on a subscription that is `trialing` and not yet in the ledger (Review Focus 3, backlog 74):
  1. Retrieve the subscription with `expand: ['default_payment_method']`.
  2. Insert the ledger row with `user_id` (`org_billing.created_by`), `email_hash` and `card_fingerprint_hash`.
  3. On a unique violation, call `subscriptions.cancel`. Then call `apply_subscription_state` with status `canceled` for that subscription only if it is the org's current subscription and no other live one exists. Notify the user in-app and with the `trial-already-used` email. Return.
  4. Otherwise call `apply_subscription_state` and send `trial-started`. Its template data is `{ trial_end, net, gross, withdrawal_url: 'https://showflow.pro/terms#withdrawal' }`.
- `customer.subscription.trial_will_end` sends the `trial-ending` email to every org admin (data `{ trial_end, net, gross, manage_url }`, `manage_url` = app Settings > Billing) and the in-app `billing_trial_ending` notice, once per subscription: it skips when `trial_ending_sent_at` is set and stamps it after sending. This is the "Day 12, We remind you" row of the design (Stripe fires the event three days before trial end; the builder confirms that in Stripe's docs and writes the finding in the runbook).
- Notifications go into `notifications` for the org's admins, with these `type` values: `billing_payment_failed`, `billing_trial_ending`, `billing_trial_used` and `billing_workspace_locked`. Members get `billing_workspace_paused`. One notice is sent per person for each lock transition.

**Tests** (each with a fake Stripe and a fake event):
- A bad signature gives 400.
- A duplicate `done` event gives 200 with no work.
- `busy` gives 503.
- A handler that throws gives 500, `processed_at` stays null, and the retry applies the event.
- `checkout.session.completed` links `stripe_subscription_id` from `client_reference_id`.
- `customer.subscription.updated` with a stale payload status `active` uses the fresh `retrieve` result `past_due`.
- A first `trialing` subscription writes the ledger and sends `trial-started`.
- A second `trialing` subscription for the same user cancels it and grants no access: the org's `billing_locked` is unchanged in the recorded RPC calls.
- A repeated card fingerprint also cancels.
- `invoice.payment_action_required` stores `action_url`, and `invoice.paid` clears it.
- `invoice.payment_failed` notifies admins only.
- `trial_will_end` sends `trial-ending` once; a second delivery of the same event type for the same subscription sends nothing.
- `price.updated` calls the `refresh_plan` path.
- An event for a deleted org cancels the orphan subscription and returns 200.
- An event for a non-current subscription while the current one is live is ignored.
- With two live subscriptions and `billing_autocancel_enabled` false, the handler only writes `platform_audit_log` and alerts.

- [ ] Steps 1 to 5. Commit with `"add stripe webhook handler"`.

### Task 15: `billing-cleanup`

**Files:**
- `supabase/functions/billing-cleanup/…`
- The template `workspace-deletion-warning.tsx`, plus its registry entry
- `config.toml` and the system-map entries
- The `cron-health-watcher` registry, if crons are listed there

**Interfaces:**
- POST requires `requireCronSecret`. It runs these steps in order, and each step catches and logs its own errors so one failure doesn't stop the rest:
  1. Abandoned orgs: `incomplete` and at least 7 days old. Expire open sessions, then check for a live subscription in Stripe. If one exists, run `syncOrgFromStripe`. Otherwise call `delete_abandoned_signup_org`, then `customers.del`.
  2. Unconfirmed signup users older than 7 days that have `signup_org_name` metadata: `auth.admin.deleteUser`.
  3. Retention warnings and deletion, as in spec Q5. These read `getActiveOrgs(admin, { includeLocked: true })`.
  4. Purges: `stripe_events` older than 90 days, `signup_throttle` older than 24 hours, and ledger rows older than 3 years.
  5. A System Health flag for any org with `past_due_since` older than 21 days, written as a super-admin notification once per org per transition.

**Tests:** one per step.
- An abandoned org with a live subscription is synced, not deleted.
- The 30-day warning is sent once, and a second run sends nothing.
- Deletion at 12 months cancels a live subscription first, then calls `delete_lapsed_org`.
- An org with only one warning stamped is not deleted.
- Each purge issues the right `delete … lt` filter.
- A Stripe failure in step 1 still runs steps 2 to 5.

- [ ] Steps 1 to 5. Commit with `"add nightly billing cleanup"`.

## Phase D: Frontend

Each frontend task writes its component or hook tests first with `renderWithProviders`, runs `npx vitest run <file>` to see them fail, implements, runs them again to see them pass, then commits. The copy goes in `src/i18n/locales/{en,de}/billing.json`, added in Task 16. The key parity and copy-lint tests must pass in every task.

### Task 16: Data layer, hooks, i18n namespace, routes

**Files:**
- `src/data/billing.ts` and its test
- `src/hooks/useBilling.ts` and its test
- `src/features/auth/realtimeInvalidations.ts`
- `src/config/app.config.ts`
- `src/i18n/locales/{en,de}/billing.json`, plus the i18n registration
- `src/i18n/terms.ts`

**Interfaces:**
- `fetchOrgBillingStatus(client, orgId): Promise<BillingRow|null>` (from the `org_billing_status` RPC)
- `fetchBillingPlan(client, lang): Promise<PlanDisplay>` (from `billing-plan`)
- `startCheckout(client, args: { org_id?; org_name?; org_kind?; lang }): Promise<string>`
- `openPortal(client, orgId): Promise<string>`
- `syncBilling(client, orgId): Promise<BillingStatus>`
- Hooks:
  - `useOrgBilling(orgId)` uses the key `['billing','status',orgId]` with `refetchInterval: 5 * 60_000` and `refetchOnWindowFocus: true`, so the time ceiling is noticed (Review Focus 2).
  - `useBillingAccess()` returns `billingAccess(currentOrg, row, new Date())`.
  - `useBillingPlan()`, `useStartCheckout()`, `useOpenPortal()` and `useSyncBilling()`.
- `REALTIME_INVALIDATIONS` gains `{ table: 'org_billing', keys: [['billing']] }` and `{ table: 'organizations', keys: [['billing']] }`.
- `ROUTES` gains `SIGNUP_WORKSPACE: '/signup/workspace'` and `BILLING_RETURN: '/billing/return'`. `SIGNUP` already exists and becomes a redirect (Task 17). `APP_META` gains `TRIAL_START_URL` (`${MARKETING_URL}/start`).
- `TERMS` gains `trial`, `subscription`, `billing` and `workspacePaused`, in EN and DE.
- The `billing.json` keys cover every in-app string, under the groups `workspace.*`, `return.*`, `locked.*`, `banner.*`, `pill.*`, `settings.*`, `platform.*` and `price.*`. `workspace.*` and `return.*` copy is taken verbatim from `CheckoutDesign.tsx` (screens 4 and 6a to 6c), with "shows and artists" written as `{{shows}}` and `{{artists}}`; the rest from the in-app design. DE copy is in Du-form. The `/start` and inbox copy lives in the landing repo (Task 25), not here.

**Tests:**
- Each data function goes through `supabaseFake`, checking the RPC or function name and its args.
- `useBillingAccess` with a `past_due_since` 31 days old returns `locked`.
- `keyParity.test.ts` and `copyLint.test.ts` pass.

- [ ] Steps 1 to 5. Commit with `"add billing data layer, hooks and copy"`.

### Task 17: Signup shell, redirect and workspace page

**Files:**
- `src/components/signup/SignupShell.tsx` and its test
- `src/components/signup/OrgKindCards.tsx` and its test
- `src/pages/SignupRedirect.tsx` and its test
- `src/pages/SignupWorkspacePage.tsx` and its test
- `src/components/billing/PriceLine.tsx` and its test
- `src/index.css` and `tailwind.config.ts` (tokens `--signup-ground` #050507 and `--signup-glow` for the violet radial glow, exposed as `bg-signup-ground` and a `bg-signup-glow` utility)
- `src/App.tsx`
- `src/pages/AuthCallbackPage.tsx`, which gets the "Continue" button gate for `redirect=/signup/workspace` (backlog 38)

**Interfaces:**
- `<SignupShell step?: string; layout: 'split'|'center'; children />` renders the landing look of `CheckoutDesign.tsx`: a 64px mini header with the `StageMark` wordmark on the left and the step label ("Step 2 of 3") on the right, a dark ground with the violet glow, and either a two column body (intro left, card right, one column under 900px) or a centered column. It uses only primitives and the new tokens, and forces the dark palette for its subtree.
- `<OrgKindCards value onChange lang />` renders one radio card per `ORG_KINDS` entry with `ORG_KIND_LABELS[kind][lang].title` and `.desc`, in a two column grid.
- `<PriceLine plan={PlanDisplay|null} interval="month"|"year" variant="trial"|"plain" />` renders, as two lines, "14 days free, then {{net}} plus VAT" (`trial`) or "{{net}} plus VAT" (`plain`), then "{{gross}} including 19% German VAT". It renders nothing when `plan` is null.
- `SignupRedirect` (on `ROUTES.SIGNUP`) does `window.location.replace(APP_META.TRIAL_START_URL + location.search)`.
- `SignupWorkspacePage` (authenticated, outside the org gate) is screen 4 of `CheckoutDesign.tsx` inside `SignupShell step="Step 2 of 3" layout="split"`:
  - left: eyebrow "Email confirmed", "Almost there. Secure your account.", and the three reassurance rows (lock, card, sparkles icons) with the first charge date from `trial_end_if_today`;
  - right, a card: email (read only); password with hint "At least 10 characters." only when the user has no password; a divider; workspace name and `OrgKindCards`, prefilled from metadata; the plan summary row "ShowFlow, monthly" (or yearly, from `signup_interval`, default month) with `PriceLine` (`plain` when `trialEligible` is false); the "start right away" checkbox only when `signup_start_now_at` is missing (a user arriving from `NoOrgScreen`), which then writes it to metadata; "Continue to payment"; "Secure checkout by Stripe".
  - The button calls `startCheckout({ org_name, org_kind, interval, lang })` and does `window.location.assign(url)`. It shows "This replaces your unfinished workspace {{name}}" when an `incomplete` org exists, and maps 409 `checkout_in_progress` to the toast "Your card page is already open in another tab."
  - There is no interval toggle on this page (the design has none); switching later is in the Customer Portal.

**Tests:**
- `SignupRedirect` sends `/signup?interval=year` to `https://showflow.pro/start?interval=year`.
- `OrgKindCards` renders `ORG_KINDS.length` cards and the German titles for `de`.
- The workspace page shows the password field only for a user without a password.
- It shows "ShowFlow, yearly" when `signup_interval` is `year`, and passes `interval: 'year'` to `startCheckout`.
- It shows the "start right away" checkbox only when `signup_start_now_at` is missing, and keeps the button disabled until it is ticked.
- With an existing `incomplete` org it shows the replace notice; a 409 shows the tab toast.
- `PriceLine` with null renders nothing; `plain` has no "14 days free".
- `eslint/ui-conventions.js` reports nothing for `src/components/signup/` (no raw colours).

- [ ] Steps 1 to 5. Commit with `"add signup shell and workspace setup page"`.

### Task 18: Return page, lock screen, route gate

**Files:** `src/pages/BillingReturnPage.tsx`, `src/pages/BillingLockedScreen.tsx`, `src/features/auth/ProtectedRoute.tsx`, and the tests for all three.

**Interfaces:**
- `BillingReturnPage` is screens 6a to 6c of `CheckoutDesign.tsx` in `SignupShell layout="center"`, with state `'waiting'|'ready'|'slow'`. It polls `useOrgBilling` every 2 seconds and calls `syncBilling` once at 10 seconds.
  - `waiting`: spinner, "Payment details saved", "Setting up your workspace.", "This takes a few seconds. Keep this tab open."
  - `ready` on `trialing` or `active`: check mark, "Your trial is on", "Welcome to ShowFlow.", "{{org}} is ready. Your trial runs until {{date}}. We'll email you three days before it ends." (for `active` without a trial: "{{org}} is ready." only), and the button "Open your workspace" to `ROUTES.DASHBOARD`. No automatic redirect.
  - `slow` after 30 seconds: "Still waiting on Stripe", "This is taking longer than usual.", "Your card is saved with Stripe and nothing is charged twice. Check again in a moment, or tell us if it doesn't clear." Buttons "Check again" (calls `syncBilling`, back to `waiting` for another 30 seconds) and "Contact support" (`mailto:` the support address in `APP_META`).
- `BillingLockedScreen` uses the layout of `SuspendedOrgScreen`. It takes the props `{ reason: 'incomplete'|'ended'|'past_due_ceiling'; isAdmin: boolean }`.
  - For an admin, "Restart subscription" calls `startCheckout({ org_id })`, or "Finish adding your card" for `incomplete`. It also shows "Export your data" and "Sign out".
  - For a member, it shows "Switch to {{org}}" (when other orgs exist), "Export my own data" and "Sign out".
- `ProtectedRoute`: right after the suspended check, if `useBillingAccess().access === 'locked'` and the user is not a super-admin, and the path is not in `[SIGNUP_WORKSPACE, BILLING_RETURN]` and is not the Settings billing tab, it renders `BillingLockedScreen`.

**Tests:**
- The return page shows `ready` with the trial end date on `trialing` and does not navigate by itself; "Open your workspace" goes to the dashboard. It calls sync once at 10 seconds and shows `slow` after 30 seconds (fake timers); "Check again" calls sync and returns to `waiting`.
- The locked screen shows the admin variant and the member variant.
- `ProtectedRoute` renders the lock for `canceled`, renders children for an exempt org with no row, renders children for a super-admin, renders children on `/billing/return`, and renders the lock when `past_due_since` is 31 days old (Review Focus 2).

- [ ] Steps 1 to 5. Commit with `"gate locked workspaces in the app"`.

### Task 19: Trial pill and banners

**Files:**
- `src/components/billing/TrialPill.tsx` and its test
- `src/components/billing/BillingBanner.tsx` and its test
- Modify `src/components/layout/AppLayout.tsx`

**Interfaces:**
- `TrialPill` renders only for admins when `notice === 'trial'`. It sits above the user card, where `AutopilotStatusCard` is, and links to Settings > Billing.
- `BillingBanner` renders above `<main>` for admins. It uses the amber `TONES` entry for `past_due` ("Update card", which opens the Portal), `confirm_payment` ("Confirm your payment", which opens `action_url`) and `add_card` ("Add a card", which starts a Checkout with no trial).

**Tests:**
- The pill is hidden for producers.
- The pill shows "Trial ends {{date}}" formatted with `formatDateDMY`.
- Each banner variant renders the right button.
- Nothing renders for `null`.

- [ ] Steps 1 to 5. Commit with `"show trial pill and billing banners"`.

### Task 20: Settings > Billing tab

**Files:** `src/components/settings/billing/BillingTab.tsx` and its test, and `src/pages/SettingsPage.tsx`.

**Interfaces:**
- The tab value is `"billing"`, with the icon `CreditCard`. It is in the `organization` group after Skills, and shows only for admins of `billing_mode = 'stripe'` orgs.
- The `WIDE_TABS` list is unchanged.
- The tab renders outside the lock (Task 18 allowlist), with the cards from the design: Subscription and If you cancel.

**Tests:**
- The tab is hidden for an exempt org and for producers.
- It shows "Trial ends" and "First charge" rows for `trialing`.
- "Manage billing" calls `openPortal`.

- [ ] Steps 1 to 5. Commit with `"add settings billing tab"`.

### Task 21: Login, no-org screen and org switcher entry points

**Files:** `src/pages/LoginPage.tsx`, `src/pages/NoOrgScreen.tsx`, `src/components/layout/OrgSwitcher.tsx`, and their tests.

**Interfaces:**
- On `LoginPage`, when `self_serve_signup_enabled` is on, the line reads "New here? Start a free trial or book a demo". "Start a free trial" goes to `APP_META.TRIAL_START_URL` (landing `/start`). "book a demo" keeps the `${APP_META.MARKETING_URL}/signup` link. When the setting is off, the line is unchanged. The flag is read through a public `billing-plan` field `signup_enabled: boolean`, added to Task 10's response.
- `NoOrgScreen` gets a secondary link "Start your own workspace" that goes to `ROUTES.SIGNUP_WORKSPACE`. `OrgSwitcher` gets a "New workspace" item. Both show only when the flag is on.

**Tests:**
- The login page with the flag off shows exactly "Book a demo".
- With the flag on it shows both links with the right hrefs.
- `NoOrgScreen` shows the link only when the flag is on.

- [ ] Steps 1 to 5. Commit with `"add trial and new workspace entry points"`.

### Task 22: Platform console billing column and edit dialog

**Files:** `src/components/platform/OrganizationsTab.tsx`, `src/components/platform/EditOrgDialog.tsx`, `src/data/platform.ts`, and their tests.

**Interfaces:**
- `fetchAllOrgs` also selects `billing_mode` and `org_billing(status, trial_end, past_due_since)`.
- A Billing column goes after Type. Its `StatusPill` tones are: Exempt is neutral, "Trial until {{date}}" is accent, Paying is success, "Payment failed, {{n}} days" is amber, and Paused is red.
- `EditOrgDialog` gets a segmented control (Exempt / Pays through Stripe) and a "Re-sync from Stripe" button. Both call `billing-admin`. Switching a live org to Exempt opens a confirm dialog first.

**Tests:**
- Each pill renders for its status.
- Switching to Exempt on a live org asks for confirmation, then calls `billing-admin` with `set_mode exempt`.
- Re-sync calls `resync`.

- [ ] Steps 1 to 5. Commit with `"show billing state in the platform console"`.

## Phase E: Docs, compliance and end to end

### Task 23: Docs, trust, legal copy, help, changelog, e2e

**Files:**
- `docs/adr/0014-self-serve-signup-and-billing.md`, plus the "amended by 0014" line in ADR 0005 and the `docs/adr/README.md` key decisions
- `CLAUDE.md` (the edge function list, the architecture tree, the "Test accounts" paragraph and the `/signup` line, now "/signup redirects to the landing page's /start", plus a Versioning-style note that `billing-plan` is consumed by the landing page like `changelog.json`)
- `docs/runbooks/billing.md`: the Stripe dashboard setup from rollout step 2, the secrets, where `BILLING_HASH_SALT` is backed up, the `SIGNUP_TRUST_XFF` finding, and how to flip `self_serve_signup_enabled`
- `src/lib/trust/facts.ts` (Stripe and Cloudflare subprocessors, plus the retention rows for workspaces, the ledger, `signup_throttle` and `stripe_events`), then `npm run sync:mirrors` for `public/trust.json`
- `docs/legal/privacy-policy.{en,de}.md`
- `src/lib/help/items.ts`: the three items from the spec, plus "Can I withdraw from the contract", in EN and DE
- `public/changelog.md` with a MINOR bump in `package.json` and `APP_META.VERSION`, then regenerate the JSON
- `e2e/billing.spec.ts`

**Tests:**
- `facts.privacy.test.ts` passes with Stripe and Cloudflare listed in both places.
- The help copy lint passes.
- The e2e test covers: a POST to `self-serve-signup` (flag on, Turnstile secret in test mode with the always-pass key and `SIGNUP_TURNSTILE_HOSTNAME` matching it; the form itself is tested in the landing repo) → the magic link read from the local Inbucket → `/signup/workspace` → `billing-checkout` stubbed at the edge to return `/billing/return?session_id=cs_test` and to write `trialing` → the "Your trial is on" screen → "Open your workspace" → the dashboard with the trial pill. A second test opens a `canceled` org and expects the lock screen.

- [ ] **Step 1: Write the e2e spec and confirm it fails.** Run `npx playwright test --config=e2e/playwright.config.ts e2e/billing.spec.ts --trace off`.
- [ ] **Step 2: Write the docs and the legal and help changes.**
- [ ] **Step 3: Run `npm run verify:full`. Expect a PASS.**
- [ ] **Step 4: Update the PR description:**
  - "No mini." for the workspace and return pages, with the reason given in the spec.
  - A link to the landing PR from Phase F, and the merge order (landing Phase F after this PR is deployed, since it calls `billing-plan`).
  - Help center items added.
  - A changelog entry added.
  - The EXPLAIN numbers from Task 4.
- [ ] **Step 5: Commit** with `"document billing, update trust facts and add e2e"`.

## Phase F: Landing page (stefangth/showflow-pro.landingpage)

Follow that repo's CLAUDE.md: showcase kit (`ShowcaseSection`, `ShowcaseIntro`, `Stage`), `--sc-*` colours, `.container` gutter, every section owns its 120/120 padding, ids never change, no dashes or exclamation marks (`sections.test.tsx`). Start from the components in `src/pages/CheckoutDesign.tsx` (PR 65 branch) and move them into real sections; the copy there is the copy. Run `npm run build`, `npm run lint` and `npx vitest run` before pushing.

### Task 24: Plan data, pricing section, trial and demo everywhere

**Files:** `src/lib/billingPlan.ts` and its test, `src/components/IntervalToggle.tsx`, `src/sections/showcase/Pricing.tsx` (replaces the "Let's talk" pricing section, keeps `id="pricing"`), the floating header, the hero and `FinalCTAShowcase`, plus their tests.

**Interfaces:**
- `fetchBillingPlan(lang): Promise<BillingPlan | null>` calls `${VITE_SUPABASE_URL}/functions/v1/billing-plan?lang=` with the `apikey` header; `null` on any error. `useBillingPlan()` caches it for the page view. `BillingPlan` mirrors Task 10's response type.
- `IntervalToggle` is the pill-in-a-track radiogroup from the design. The Yearly badge reads "{{n}} months free" from `display.year.months_free` and is hidden when it is below 1 or `display.year` is null (then the toggle is hidden too).
- `Pricing` renders screens 1a and 1b: the plan `Stage` with net price, "per workspace, per month|per year", the VAT line with gross (and "That's {{monthly_equivalent_net}} a month, billed once a year." for yearly), "Start free trial" to `/start` or `/start?interval=year`, "Card needed. No charge for 14 days. Cancel any time.", and the Included card with "Rather see it first? Book a demo". No price line when `display` is null.
- When `signup_enabled` is false or the plan fetch fails, every "Start free trial" pill is hidden and "Book a demo" stays exactly as today.

**Tests:**
- With `signup_enabled: false` no element links to `/start`.
- Picking Yearly changes the button href to `/start?interval=year` and shows the yearly lines.
- `months_free: 0` hides the badge.
- `display: null` renders no price and no placeholder text.
- `sections.test.tsx` passes (no dashes).

- [ ] Steps 1 to 5. Commit with `"add pricing section with trial and demo paths"`.

### Task 25: `/start` and the sent state, remove the mockup route

**Files:** `src/pages/Start.tsx` and its test, `src/App.tsx` (route `/start`; delete `/design/checkout` and `CheckoutDesign.tsx`), `index.html` or the head helper for `noindex` while signups are off, and the landing `CLAUDE.md` (the `/start` page and its dependency on `billing-plan` and `self-serve-signup`, like `changelog.json`).

**Interfaces:**
- `Start` renders screen 2 (form) and screen 3 (sent) of the design. Header "Step 1 of 3". Left: the intro and the Today / Day 12 / Day 15 timeline, with prices from `billing-plan` for the interval in `?interval`. Right: the form with your name, work email, workspace name, workspace type cards from `org_kinds` (never a hard-coded list), the Turnstile widget (`VITE_TURNSTILE_SITE_KEY`), both required checkboxes, the withdrawal link to `/terms#withdrawal`, "Start your 14 day trial", "We ask for a card. You won't be charged before {{date}}. Cancel any time before then." (date from `trial_end_if_today`), and "Already on ShowFlow? Sign in" to `https://app.showflow.pro/login` (the app origin as configured, `VITE_APP_URL`).
- Submit POSTs `{ name, email, org_name, org_kind, interval, turnstile_token, accept_terms: true, start_now: true, lang }` to `self-serve-signup`. Any 200 shows the sent state ("Check your inbox", the email, "Open Gmail", "Open Outlook", "send it again", which resubmits with a fresh Turnstile token). 400 `bot_check_failed` resets the widget with an inline error; 403 shows the signups-off state.
- With `signup_enabled` false the page shows "Signups open soon" and "Book a demo" (to `/signup`) instead of the form.

**Tests:**
- Submit stays disabled until name, email, workspace name, kind, both checkboxes and the Turnstile token are present.
- The posted body carries `interval: 'year'` when the page was opened with `?interval=year`, and `start_now: true`.
- Three `org_kinds` render three cards.
- A 200 renders the sent state with the email shown.
- `signup_enabled: false` renders no form.
- `/design/checkout` is gone (route test or build check).

- [ ] Steps 1 to 5. Commit with `"add start trial page and remove checkout mockup"`. Open the landing PR, ready for review, linking PR 414.

---

## Rollout (Stefan, after merge; not a coding task)

Follow `docs/runbooks/billing.md`.
1. Set up Stripe in test mode, register the webhook and set the secrets.
2. Run `billing-admin refresh_plan`.
3. Test with test cards, a 3D Secure card and a test clock for the end of the trial.
4. Merge landing PR 64 (terms) once the lawyer has reviewed it, and the Phase F landing PR once PR 414 is deployed. In Stripe, set the Checkout branding from the design (background #050507, brand #6E5CF6, accent #A88EFF, rounded, ShowFlow glyph and wordmark, product name and description).
5. Switch to live keys and flip `self_serve_signup_enabled`.
