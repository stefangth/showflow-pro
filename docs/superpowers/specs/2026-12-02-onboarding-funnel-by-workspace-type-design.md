# Onboarding funnel by workspace type: design

**Date:** 2026-12-02 · **Status:** draft, awaiting owner approval
**Surface:** Platform console (`ROUTES.PLATFORM`), new tab "Onboarding" · **Audience:** super-admins only

## Intent

Showflow is sold to more than one kind of business: live production today, staffing
agencies next, more workspace types (`org_kind`) later. The owner wants to know where new
organizations get stuck on the way to their first real booking, split by workspace type, for
two reasons:

1. **Act on a specific customer.** See that "Messe Personal Nord has had shifts for 23 days
   but no people" and reach out or help.
2. **Decide what onboarding to redesign next.** See that staffing orgs drop off between
   "first shift" and "first people added" while production orgs do not, and fix that step.

This is step 1 of a larger onboarding effort (fast track per type, import presets per type,
sample workspace per type). Those later steps will be prioritised using what this view shows.

## Goals

- One screen that answers "where is each org stuck, and for how long?"
- A funnel per workspace type that shows how many orgs reached each step.
- Complete data: every org, including history from before this ships.
- New workspace types appear automatically, with their own step names.

## Non-goals

- No in-app behaviour tracking (which wizard step was opened, abandoned, retried). That is a
  possible later add-on (PostHog events, "approach B") once this view shows where to look.
- No PostHog changes at all.
- No customer-facing surface. Org admins do not see this.
- No German. The Platform console is English-only today (hardcoded strings in
  `src/components/platform/*`), and this tab follows it.
- No alerts or emails when an org is stuck.

## Anti-goals

- **Must not report progress that did not happen.** The Get running audit
  (`2026-08-24-get-running-audit.md`) found steps marked done with no underlying data. Every
  milestone here is "the earliest real row that proves it", never an absence of
  counter-evidence.
- **Must not use dates that lie.** `org_memberships` rows are created when an invite is
  *sent* (PR #239), so membership dates must not be read as "joined".
- Must not slow down or change the existing Organizations tab.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | Derive milestones from timestamps already stored in Postgres, via one super-admin RPC. | Shows *what* happened, not *why*. Complete, includes all history, consent-free (org-level business data, super-admin only), no tracking code. |
| B | A plus PostHog step events inside Get running, tagged with `org_kind`. | Adds the *why* for consenting users. About twice the work; partial data (consent gap); starts only on ship day. Deferred. |
| C | PostHog only. | Rejected. Tens of orgs plus a consent gap gives charts too thin to trust, and no history. |

The owner picked A. Orgs are created by a super-admin by invite (no public signup), so the
population is tens of orgs. Computing on read is cheap at that size; a trigger-maintained
milestones table was rejected as needless moving parts.

## The nine steps

Kind-neutral definitions on shared tables. "At" = the timestamp used. Every step is computed
independently (an org can add people before its first date), so a funnel bar counts "reached
this step", not "reached it in order".

| # | Key | Label (production / staffing) | At |
|---|---|---|---|
| 1 | `org_created` | Org created | `organizations.created_at` |
| 2 | `admin_in` | Admin signed in | earliest `org_invitations.accepted_at` with `role = 'admin'` for the org (see open points) |
| 3 | `first_catalog` | First production / First client | earliest `shows.created_at` |
| 4 | `first_date` | First date / First shift | earliest `show_dates.created_at` |
| 5 | `first_people` | First people added | earliest `artists.created_at` |
| 6 | `first_login` | Someone has a login | earliest `org_invitations.accepted_at` with `role = 'artist'` |
| 7 | `first_ask` | First ask sent | earliest `bookings.offered_at`, falling back to `bookings.created_at` when `offered_at` is null |
| 8 | `first_yes` | First yes | earliest `booking_audit_log.created_at` where `new_status in ('soft_booked','confirmed')`, or earliest `bookings.confirmed_at`, whichever is earlier |
| 9 | `first_contract` | First contract / First work order | earliest `hire_orders.issued_at` |

**Step 8 means "a booking became real", whoever made it happen (owner decision).** An artist
accepting an offer and a producer confirming directly (or an imported confirmed booking) both
count. Whether the people side is taking part is shown by step 6, not step 8. The query does
not filter `booking_audit_log.performed_by`.

Labels come from the English vocabulary table for the org's kind in `src/lib/orgKind.ts`
(`VOCABULARY[kind].en`): step 3 uses `Production`, step 4 `ShowDate`, step 9 `HireOrder`. A
future kind gets its labels from its own vocabulary row with no code change here.

**Steps that are not in use** (builder's call, same rule for both modules):

- Steps 7 and 8 are not in use for an org whose `booking_flow` entitlement is off.
- Step 9 is not in use for an org whose `hire_orders` entitlement is off.

Both checks use `public.is_feature_enabled(org, '<feature>')`. A step that is not in use is
drawn as a muted dot, is never the "stuck at" step, and the org is left out of that funnel
cell's denominator. An org that has reached every step that *is* in use counts as
**All steps done** (sorted to the bottom, no "For" value).

## The screen

Owner-approved mockups: version 3 option B (funnel) and version 2 (list), in
`.superpowers/brainstorm/78871-1796169424/content/` (gitignored, local).

```
Platform › Onboarding
┌ Live production · 8 orgs ──────────────────────────────────────────┐
│ [ 8 ][ 8 ][ 7 ][ 7 ][ 6 ][ 5 ][ 3 ][ 3 ][ 1 ]   count             │
│ 100% 100%  88%  88%  75%  63%  38%  38%  13%    share             │
│ Org    Admin  First  First  First   Someone  First  First  First   │
│ created signed production date people has a  ask    yes contract   │
└────────────────────────────────────────────────────────────────────┘
┌ Staffing agency · 6 orgs ──── (same, "First client", "First shift") ┐

Organization        Type        Progress            Stuck at            For
Messe Personal Nord Staffing    ● ● ● ● ◉ ○ ○ ○ ○   First people added  23 days (red)
Theater am Fluss    Production  ● ● ● ● ● ● ◉ ○ ○   First ask sent       9 days (amber)
Bühnenwerk          Production  ● ● ● ● ● ● ● ● ●   All steps done
```

**Funnel (decided by owner).** One full-width card per workspace type that has at least one
org in scope, in `ORG_KINDS` order. Inside: nine equal-width boxes holding the count and the
share of that type's orgs; the box shade lightens as the share drops. The step names sit
**below** the boxes as a row of captions, in that kind's words.

**Org list (decided by owner).** One row per org: name, type, nine progress dots, "stuck at",
"for". Hovering a dot shows a tooltip with the step label and its date ("First shift · Nov 9"),
"waiting N days" on the current step, "not yet" on later steps, "not in use" on a disabled
step 9.

**Builder's calls, stated to the owner without objection (owner may still change):**

- *Current step* = the lowest-numbered step not yet reached. "For" = calendar days
  (Europe/Berlin) since the latest timestamp among reached steps (or since `org_created` if
  only step 1 is reached). Tooltip dates use the Berlin calendar day too.
- "For" uses `StatusPill` tones from `TONES`: neutral under 3 days, amber (waiting) from 3,
  red (risk) from 14. The current step's dot matches the pill once it is amber or red, and is
  amber before that.
- Sort: stuck orgs by "for" descending, then finished orgs ("All steps done") at the bottom.
- In scope: `is_demo = false` and `status <> 'suspended'`.
- Clicking a row opens the existing `EditOrgDialog` for that org (members, resend invites).
  The org name is a button and the row's only tab stop; the dots are out of the tab order
  (hover tooltips only) and never open the dialog. A click before org details load says so.
- The funnel wraps into rows of three on narrow containers (container query), each caption
  under its box.
- English only, no new `PageMini` step, no help-center entry. The Platform console already has
  one page mini (`src/lib/minis/pages/platform.ts`, four steps); a new tab does not need its
  own, and there is no customer-facing angle. No changelog entry (super-admin surfaces never go in
  `public/changelog.md`).

## How it is built

- **RPC** `public.platform_onboarding_milestones()`: `security definer`, `stable`,
  `set search_path = public`, raises `42501` unless `is_super_admin(auth.uid())`, same shape as
  `platform_org_stats()`. Returns one row per in-scope org: `org_id, name, org_kind,
  booking_flow_enabled boolean, contracts_enabled boolean` plus one nullable `timestamptz` per step key. Grant execute to
  `authenticated` **and `service_role`** (memory: security-definer RPCs need the
  `service_role` grant or fail 42501 at runtime). Leaves `platform_org_stats` untouched.
- **pgTAP** test: non-super-admin is refused; demo and suspended orgs excluded; each step
  returns the earliest real timestamp; a membership created at invite time does **not**
  set `admin_in` or `first_login`; a 0-row org has nulls, not "done"; disabled contracts
  report `contracts_enabled = false`.
- **Data layer** `fetchOnboardingMilestones(client)` in `src/data/platform.ts`, row-coerced
  like `fetchPlatformOrgStats` (`coerceOrgKind`). Tested with `supabaseFake`.
- **Pure model** `src/lib/platform/onboardingFunnel.ts` (new): step registry (keys, order,
  vocab key for the label), `currentStep`, `daysStuck`, `tone`, `funnelByKind`, sort. Takes
  `now` as a parameter. Unit-tested first (TDD), including the vacuous-completion cases from
  the anti-goals.
- **UI** `src/components/platform/OnboardingTab.tsx` (+ `OnboardingFunnel`, `OnboardingDots`
  if it helps readability), wired into `PlatformPage` as a sixth tab after "Organizations".
  Uses `src/components/ui` primitives only: `Table`, `Tooltip`, `StatusPill`, `Metric` for
  counts and shares, `Eyebrow` for captions if uppercase. No raw colours: box shading from
  accent tint tokens. `EditOrgDialog` takes an `OrgStat`, so the tab also reads
  `fetchPlatformOrgStats` (already cached by the Organizations tab) and joins by `org_id`.

## Open points for the builder (minor, builder decides)

- `admin_in` for orgs whose first admin was added without an invitation (e.g. the super-admin
  created the org for themself, or bootstrap/legacy orgs): fall back to the earliest admin
  `org_memberships.created_at` only when that org has no admin invitation at all, and note it
  in the RPC comment.
- `first_login` also counts producer-role invites? Spec says artist only, since step 6 is
  about the people being booked. Keep it.
- Loading and error states: `Skeleton` rows and `Alert variant="destructive"` per the
  conventions.

## Done when

- A super-admin sees the Onboarding tab with one funnel per kind present and the dot list.
- Numbers match a hand count on the local seed (`npm run local:reset`) and pgTAP proves each
  milestone source.
- `npm run verify:fast` and the pgTAP suite pass; lint is clean at `--max-warnings 0`.
