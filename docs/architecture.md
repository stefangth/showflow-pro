# Architecture map

The detailed file-by-file map of the codebase. It moved here from `CLAUDE.md` so that
file stays short enough to load into every agent session. `CLAUDE.md` keeps the rules;
this file keeps the inventory. Update it when you add or move a folder or key file.

## Source tree

```
src/
  components/
    admin/         # Admin-only UI. people/ — the unified People pane (Admin > People):
                   #   PeopleTab (orchestrator: one search over pending invites + members),
                   #   InviteBar (inline invite + live duplicate detection + bulk trigger),
                   #   BulkInviteDialog, InviteRow, MemberRow, and pure helpers
                   #   peopleMatch.ts (isValidEmail/parseEmails/matchContact/filterPeople) +
                   #   roleOptions.ts (shared ROLE_OPTIONS)
    artists/       # ArtistProfileSheet
    availability/  # ArtistAvailabilityCalendar, AvailabilityPicker, OfferResponseButtons
    bookings/      # ArtistBookingsView and booking surfaces
                   #   + setup/ (BookingSetupRail, BookingProducerWaitingCard, EligibilityStep,
                   #   FirstOfferCard, FlowStep, LadderStep, RehearsalBlock, SlotsStep, TimingStep
                   #   — the guided booking-flow setup checklist shown on Shows & Bookings until
                   #   the first offer can go out; note CoverageSteps.test.tsx in this directory
                   #   is a misnamed leftover that actually tests EligibilityStep — there is no
                   #   CoverageSteps component)
    brand/         # StageMark — brand mark SVG (variants: mono outline "mark", violet tile "tile")
    calendar/      # EntityCalendar (shared month grid)
    casts/         # Cast grouping UI (dialog, sheet, section)
    chat/          # ChatPanel, MessageBubble (per-show-date threads)
    common/        # IconTooltip — shared tooltip-wrapped-icon-button helper
    consent/       # CookieConsentBanner (bottom-fixed GDPR banner), CookieConsentDialog (per-category toggles)
    dashboard/     # Role-specific dashboards (ArtistDashboard, …)
                   #   + firstRun/ (DashboardWelcome, DashboardWelcomeCollapsed, DashboardSetupRail,
                   #   SamplePreview, useDashboardFirstRun, useArtistOnboardingStatus — the "dashboard
                   #   first run" onboarding + sample-data preview shown until a workspace has real
                   #   bookings, gated per role/module)
    demo/          # Sales Demo Mode UI (visible only inside an `is_demo` org): DemoBar
                   #   (top bar: scene selector, sim clock, reset/wipe, outbox, sandbox-link
                   #   dialog, stale-seed warning whenever `demo_state.seeded_on` is not
                   #   today), DemoBadge (sidebar "DEMO" pill), DemoOutbox (captured-send
                   #   viewer: new-send count, emails open in a sandboxed iframe preview;
                   #   the bell auto-opens on the notifications cue), DemoScriptRail (picking a
                   #   scene here or in SceneSelect navigates to its route and sets its
                   #   persona; admin scenes clear view-as; "Pop out" moves it and the
                   #   operator controls into their own window at ROUTES.DEMO_SCRIPT
                   #   (DemoScriptPage) so a screen share never shows the script: the two
                   #   windows talk over src/lib/demo/channel.ts, a per-org BroadcastChannel), SceneSelect + SandboxLinkDialog — mints/revokes
                   #   `demo_sandbox_links` rows (via useCreateSandboxLink/useRevokeSandboxLink/
                   #   useSandboxLinks in src/hooks/useDemo.ts) and copies the public
                   #   `/sandbox/:token` URL (SandboxViewerPage) for a leave-behind demo tour
    filters/       # Reusable filter/sort/view-toggle controls
    platform/      # Super-admin platform console UI (OrganizationsTab, PlatformAdminsTab,
                   #   PlatformDefaultsTab, EditOrgDialog, NewOrgDialog, OrgInvitePopover,
                   #   OrgMembersPopover, SystemHealthTab, UsersTab + UserDetailSheet — a cross-org
                   #   searchable user directory backed by platform-list-users/platform-manage-user,
                   #   letting a super-admin add/remove org memberships, link an artist, change
                   #   email, force a password reset, suspend/unsuspend, or delete) + pure utilities
                   #   (platformFormat.ts, templateText.ts) + systemHealth/ (OverallStatusBanner,
                   #   DomainSummaryGrid, EdgeFunctionsPanel, ScheduledJobsPanel, UptimeBar,
                   #   RecentRunsList, primitives)
    catalog/       # Production catalog CRUD: ShowFormDialog (create/edit shows) + ProductionsPage support
    shows/         # ShowDateDetailSheet — the full per-date booking management surface;
                   #   ShowDateFormDialog — create/edit show_dates (in-app);
                   #   date/ (CockpitShell, CockpitHeader, CockpitRail, CockpitFooter, CockpitPager,
                   #   CockpitCastList, TierTimeline, SlotMeter, DryRunDialog, EligibilityBookList,
                   #   RequiredSkillsSection — the "show date cockpit": header + fill meter + one
                   #   primary action, sticky facts/activity rail, tabs for cast/offers/hire-order/
                   #   chat/setup — this is the internal layout of ShowDateDetailSheet);
                   #   hireOrders/ (HireOrdersCard + GenerateHireOrderDialog: the per-date
                   #   hire-order surface embedded in ShowDateDetailSheet, feature-gated)
    hireOrders/    # Shared hire-order document primitives (OrderFactsRail, OrderTimeline)
                   #   used by the HireOrderDetailPage viewer; edit/ (FieldSection, ProvenanceChip,
                   #   SetupCallout — support for HireOrderEditPage); import/ (HireOrderImportDialog +
                   #   MapStep/RangeStep/ResolveStep/ReviewStep — bulk hire-order import wizard);
                   #   setup/ (SetupRail, CountersignStep, LetterheadStep, TermsStep,
                   #   ProducerWaitingCard — the guided hire-orders setup checklist)
    settings/      # AirtableSyncTab (schema-driven mapping + catalog linking), OrganizationTab,
                   #   CastsCitiesTab, ProductionOwnershipTab, DocumentationTab (+ MarkdownDoc,
                   #   SystemMapCanvas, SystemMapReference — Settings → Documentation → System Map),
                   #   hireOrders/HireOrdersTab (Letterhead, Numbering, OrderDefaults,
                   #   TermsVariants, Countersign cards; Settings > Hire orders, admin-only)
                   #   + hireOrders/fields/ (CountersignFields, LetterheadFields, TermsLibraryPicker
                   #   — extracted field groups reused by the Hire-orders settings cards)
                   #   + hireOrders/template/ (the PDF template WYSIWYG editor at
                   #   ROUTES.HIRE_ORDER_TEMPLATE: outline / live browser-rendered PDF /
                   #   inspector panes over the semantic role registry in
                   #   src/lib/hireOrders/pdf/pdfTheme.ts)
                   #   + emailTemplates/ (Settings → Email templates: EmailTemplatesTab, the coverage
                   #   registry of every transactional email with trigger/recipient/status + preview,
                   #   and EmailTemplateEditorPage at ROUTES.EMAIL_TEMPLATE over email_copy/email_theme;
                   #   gated by the edit_email_templates capability)
                   #   + templateEditor/ (domain-neutral editor kit — shell, generic outline, copy +
                   #   role-style controls, override-map helpers — shared by the PDF and email editors)
                   #   + bookingFlow/ (BookingFlowTab, FlowPresets, FlowRail, FlowTimeline, auditKeys.ts
                   #   — Settings → Booking Engine / Booking Flow: response window, digest hours,
                   #   flow presets, and the settings-change audit trail from src/data/settingsAudit.ts)
                   #   + rolesRights/ (RolesRightsTab, RightGroupCard, RightRow, EditingPickerCard,
                   #   StagedChangesCard, ChangeLogDialog — Settings → Roles and rights, the
                   #   org-admin UI over the src/lib/capabilities.ts registry)
                   #   + permissions/ (PermissionsMatrix, PermissionRow — the super-admin
                   #   platform-mode capability editor embedded in
                   #   src/components/platform/EditOrgDialog.tsx; the org-admin surface moved to
                   #   rolesRights/ above)
                   #   + trust/ (TrustDataTab, OrgDataCard, VisibilityMatrix, RetentionCard,
                   #   YourDataCard, DocumentsCard — Settings → Trust & data, the in-app half of
                   #   the Trust Center; renders src/lib/trust/facts.ts scoped to the active org)
    setup/         # Shared module-onboarding-rail chrome used by dashboard/bookings/hire-orders setup
                   #   checklists: SetupChecklistSheet, SetupStepRow, setupRailMode.ts (banner →
                   #   collapsed bar → button → hidden), useModuleOnboardingRail, useRailDismissed
    layout/        # AppLayout (sidebar + topbar shell), NotificationsList (notification bell popover)
    minis/         # Page minis: PageMini (frame: pure PageMiniView + thin container),
                   #   atoms.tsx (token-only miniature atoms) and illustrations/<Page>Mini.tsx
                   #   (four illustration nodes per route, barreled by illustrations/index.ts ART).
                   #   Copy lives in src/lib/minis. See the New page checklist.
    runOfShow/     # Run of show editor (module `run_of_show`, ships dark): RunOfShowTab (read-only tab
                   #   in the date cockpit), RunOfShowGrid + GridRow + EditableCell + RowMenu + ColumnMenu +
                   #   ColumnResizeHandle + RowArtistsCell (the editor grid), RunOfShowReadTable +
                   #   RunOfShowArtistChips (read-only views), TotalVsPlan, RunOfShowHeader, ExportRunOfShowMenu
                   #   (editor-only PDF + CSV download, both built in the browser), and pure
                   #   dragOrder.ts / gridKeyboard.ts. Copy lives in the `runOfShow` i18n namespace.
                   #   follow/ (FollowLive, FollowHeader, FollowFooter, FollowStatePill, FollowTabBand, JumpToNow,
                   #   followTiming.ts, useFollowScroll: the follow view that tracks the current row, B2).
                   #   timer/ (SpeakerTimer, the full-screen countdown face shared by the in-app timer page and
                   #   timer share links; openRunOfShowTimer opens one named window per sheet).
    ui/            # shadcn primitives — DO NOT edit by hand, regenerate via shadcn
  config/
    app.config.ts  # ROUTE_FEATURES (entitlement-gated routes), route constants (ROUTES), BOOKING_ENGINE_DEFAULTS, CHAT_ARCHIVE_DAYS
  data/            # Data-access layer: fetchX(client, args) / mutateX(client, args) functions
                   #   that take the Supabase client as a parameter. Hooks are thin wrappers.
                   #   Domains: account, admin, artistImport, artists, airtableKey, airtableMapping,
                   #   airtableSchema, airtableSettings, airtableSync, authLinks (requestLoginLink,
                   #   magic-link login), blockedDates (artist self-declared blocked dates,
                   #   explicitly active-org-scoped), bookings, capabilities (org capability rows
                   #   backing src/lib/capabilities.ts), casts, chats, cities, customFields,
                   #   demo (sales Demo Mode: resetDemoOrg/wipeDemoOrg/createDemoOrg + demo-ops
                   #   invocation (cue results carry `affected`/`reason`, plus `order_id`/
                   #   `order_no`/`recipient_name` for the hire-order cue), demo_captured_sends
                   #   outbox, demo_state sim clock/scene/`seeded_on`/`cue_targets`,
                   #   demo_sandbox_links — the leave-behind read-only link — createSandboxLink/
                   #   revokeSandboxLink/fetchSandboxLinks plus fetchSandboxSnapshot which reads
                   #   the public sandbox-view function),
                   #   eligibility (show/date required-skill union), emailTemplates, entitlements,
                   #   hireOrders, invitations, members, notificationPreferences, notifications, orgs,
                   #   platform, platformUsers (cross-org user directory + membership/artist-link/
                   #   manage-user actions backing Platform → Users), profiles, remoteSheet, settings,
                   #   settingsAudit (settings change-audit log), shows, showDates, showAssignments
                   #   (production ownership, explicitly active-org-scoped), skills, systemMap,
                   #   runOfShow (sheets, rows, row artists, cells/columns RPCs, booked artists for a date,
                   #   ensureRunOfShowSheet over the ensure_run_of_show_sheet RPC, own booking status on a date).
                   #   runOfShowFollow (the run_of_show_follow_state RPC: the narrowed live read follow views and
                   #   booked artists poll, no caller/run/step).
                   #   Test with supabaseFake.ts (never vi.mock the client).
  features/
    auth/          # AuthContext (org-aware: currentOrg/orgs/switchOrg, isSuperAdmin),
                   #   realtimeInvalidations.ts (REALTIME_INVALIDATIONS table→query-key map; the run of show
                   #   tables are deliberately NOT in it: their realtime is page/tab-scoped via useRunOfShowRealtime),
                   #   ProtectedRoute (org gate → NoOrgScreen / SuspendedOrgScreen;
                   #   super-admins bypass org gate and suspended-org check),
                   #   PlatformRoute (super-admin-only gate for /platform, no org required),
                   #   orgRoles.ts (multi-org role utilities),
                   #   resetPassword.ts (pure hash-parse / redirect-safety / schema helpers)
    consent/       # ConsentContext, ConsentProvider, useConsent hook — localStorage-backed GDPR consent state
                   #   (key: showflow.consent.v1; categories: analytics, sessionReplay, errorTracking)
                   #   ConsentProvider wraps the routing tree (inside BrowserRouter, outside AuthProvider/EditorProvider).
    editor/        # Super-admin-only UI editor: EditorContext, EditorToolbar, EditorSidePanel,
                   #   ColumnLayoutEditor, columnRegistries, types,
                   #   editorAccess.ts (canUseEditor — the super-admin-only gate
                   #   shared by the provider, toolbar, toggle and AppLayout).
                   #   Persists page access / column templates / table permissions in
                   #   app_settings (keys: editor_page_access, editor_column_templates,
                   #   editor_table_permissions). EditorProvider wraps the whole app.
                   #   Read-only hook for page components: useEditorConfig().
    i18n/          # VocabularyBridge (feeds the active org's workspace-type vocabulary from
                   #   orgKind.ts to i18next as interpolation defaultVariables) + vocabulary.ts
  hooks/           # Domain hooks (useMyArtist, useEligibleArtists, useChatParticipant,
                   #   useJustArrived (arrival highlight + "Just now" pill for new Today-board
                   #   feed rows and at-risk cards),
                   #   useArtistEligibleDates, useSettingsWarnings,
                   #   useSkills/useArtistSkills, useNotifications/useMarkNotificationRead/
                   #   useMarkAllNotificationsRead, useNotificationPreferences,
                   #   useMyProfile/useUpdateMyProfile,
                   #   useOrgMembers/useRemoveOrgMember/useSetOrgMemberRole,
                   #   usePendingInvitedArtists, usePendingArtistInvitations (pending artist-role
                   #   invitations for the Artists-page revoke/resend controls),
                   #   useInvitationMutations (shared create/resend/revoke for the People pane),
                   #   useNavCounts (sidebar badge counts),
                   #   useSystemHealth (useCronHealth, useEdgeFnLogs/Metrics, useEmailHealth,
                   #   useHealthDaily), useShows/useShowDates/useCities/useAllCities,
                   #   useBookingFlow (effective org booking-flow policy), useBookingSetup
                   #   (booking-setup-rail readiness), useHireOrders (draft/issue/preview/
                   #   download-url actions, terms, useDatesReadyForHireOrder), useHireOrderSetup
                   #   (hire-orders-setup-rail readiness), useOrderBlockers (issuing blockers),
                   #   useMyBlockedDatesCount, usePlatformUsers (Platform → Users query/mutations),
                   #   useSettingsAudit, useOrgKind (active org's workspace type + vocabulary),
                   #   useRunOfShow (run-of-show sheet, row and cell queries/mutations),
                   #   useRunOfShowView/useRunOfShowAccess/useMyBookingStatusOnDate/useRunOfShowRealtime
                   #   (editor view model, edit/read access, artist booking gate, scoped realtime),
                   #   useRunOfShowFollow (live state for follow views and the timer: realtime for staff, the
                   #   polled follow RPC for artists), useServerOffset (server clock offset from a body's
                   #   serverNow and the request midpoint))
                   #   + UI hooks (use-mobile, use-toast)
  integrations/
    supabase/
      client.ts    # Single shared Supabase client
      types.ts     # AUTO-GENERATED — never edit
  lib/             # Shared utilities: utils.ts (cn helper), demo/ (Demo Mode: scenes.ts
                   #   bilingual scene/cue definitions + CUE_PREREQ, staleness.ts
                   #   demoStaleDays, events.ts window events), dates.ts (parseDateOnly,
                   #   formatDateDMY, formatDateWithWeekday, toDateKey — all timezone-safe),
                   #   avatar.ts, bookings.ts, catalog.ts (isSyncedShow/Date, canHardDeleteShow/Date),
                   #   settings.ts (dedupeProgramPairs, effectiveSlots), singleFlight.ts,
                   #   hireOrders/kpis.ts (computeOrderKpis), entitlements.ts + capabilities.ts
                   #   (the two per-org gating registries, see Key files table), orgKind.ts
                   #   (per-org workspace-type registry: OrgKind, ORG_KINDS, ORG_KIND_LABELS,
                   #   VOCABULARY vocabulary tables; mirrored to
                   #   supabase/functions/_shared/orgKind.ts via sync:mirrors), identity.ts
                   #   (re-exports the login-email-first contact resolution from
                   #   _shared/identity.ts — see ADR-0011), notificationCategories.ts,
                   #   minis/ (page-mini content: types.ts, pages/<page>.ts bilingual MiniDefs,
                   #   index.ts MINIS registry, resolveMiniRole; illustrations live in
                   #   src/components/minis. See the New page checklist),
                   #   runOfShow/ (timing.ts: computed clock times from durations; durationInput.ts,
                   #   viewModel.ts, errors.ts: editor helpers; exportCsv.ts: CSV builder +
                   #   file names; pdf/: the A4 landscape react-pdf document, lazy-loaded on export)
  pages/           # One file per route, default-exported
                   #   Key pages: DashboardPage, ShowsBookingsPage (ROUTES.BOOKINGS),
                   #   ProductionsPage (ROUTES.PRODUCTIONS) — admin+producer catalog CRUD + drag-reorder,
                   #   ArtistsPage (admin+producer), AvailabilityPage (artist),
                   #   AdminPage, SettingsPage, ChatsListPage
                   #   ProfilePage (ROUTES.PROFILE) — user profile + in-app password change
                   #   ResetPasswordPage (ROUTES.RESET_PASSWORD) — request + set (public, no auth)
                   #   PlatformPage (ROUTES.PLATFORM) — super-admin console; uses PlatformRoute
                   #   HireOrdersPage (ROUTES.HIRE_ORDERS, /hire-orders) — list page (KPIs, table,
                   #     slide-over, new-order wizard, import dialog) with its own setup rail; feature-gated
                   #   HireOrderDetailPage (ROUTES.HIRE_ORDER_DETAIL, /hire-orders/:id): the
                   #     single hire-order viewer (admin/producer/artist; feature-gated route)
                   #   HireOrderEditPage (ROUTES.HIRE_ORDER_EDIT, /hire-orders/:id/edit) — edit a
                   #     draft order's snapshotted fields before issuing; feature-gated
                   #   EmailTemplateEditorPage (ROUTES.EMAIL_TEMPLATE) — WYSIWYG editor over
                   #     email_copy/email_theme for one transactional template + live preview;
                   #     gated by the edit_email_templates capability
                   #   RunOfShowPage (ROUTES.RUN_OF_SHOW, /run-of-show/:showDateId) — the full-page run of
                   #     show editor (read-only for non-editors); ROUTE_FEATURES-gated on run_of_show
                   #   RunOfShowTimerPage (ROUTES.RUN_OF_SHOW_TIMER, /run-of-show/:showDateId/timer) — the in-app
                   #     speaker timer, opened in its own window without AppLayout, so it applies the org
                   #     vocabulary and the language_packages gate itself (usePublicVocabulary)
                   #   AuthCallbackPage (ROUTES.AUTH_CALLBACK, /auth/callback, public) — landing
                   #     page for magic-link and invite-link sign-in; parses the auth hash, then
                   #     redirects via safeRelativeRedirect to the caller's ?redirect= path
                   #   FeatureDisabledScreen — shown by ProtectedRoute/ModuleGate for a
                   #     ROUTE_FEATURES route the current org lacks the entitlement for
                   #   NoOrgScreen — shown when a signed-in user belongs to no org (invite-only
                   #     onboarding: nothing to do but wait for an invite)
                   #   SuspendedOrgScreen — shown when the active org is suspended; lets a
                   #     multi-org user switch to another non-suspended org
                   #   DevCockpitHarness — dev-only (import.meta.env.DEV-gated, registered
                   #     directly in App.tsx, not via ROUTES) visual harness for pixel-diffing the
                   #     show-date cockpit against its design prototype; never mounted in production
                   #   Public pages (no auth): UnsubscribePage, PrivacyPage, ImpressumPage,
                   #   AcceptInvitePage, ResetPasswordPage, AuthCallbackPage,
                   #   SandboxViewerPage (ROUTES.SANDBOX, /sandbox/:token) — the leave-behind
                   #     read-only demo tour a prospect opens with no login: fetches a curated
                   #     snapshot via fetchSandboxSnapshot (sandbox-view function) and renders
                   #     expired/revoked/not_found empty states, or a read-only KPI+table view
                   #     with no mutate controls
                   #   /signup redirects to /login (no standalone signup page).
  types/           # Domain types extending Supabase row types
docs/
  app-logic.md    # Domain guide (roles, data model, booking flow) — for admins/producers
  system-map.md   # Automation engine map (trigger→function→data→effect) — mirrored by src/data/systemMap.ts (in-app canvas); update both in the same PR as any automation change
  legal/          # Privacy policy + impressum in EN/DE (served by PrivacyPage, ImpressumPage)
supabase/
  functions/       # Deno edge functions
    _shared/transactional-email-templates/  # React Email templates + registry
  migrations/      # SQL migrations — read-only, generated via the migration tool
```

## Key files to reference

| File | Purpose |
|------|---------|
| `src/config/app.config.ts` | ROUTE_FEATURES (entitlement-gated routes), ROUTES, BOOKING_ENGINE_DEFAULTS (canonical booking-engine fallbacks; mirrors `_shared/settings.ts`), CHAT_ARCHIVE_DAYS |
| `scripts/sync-mirrors.mjs` | Generator for every dual-homed frontend/edge file. **`scripts/mirrors.manifest.json` is the source of truth for what is mirrored — read it rather than any list in this file.** Two modes: `file` (whole file, stamped with a `// GENERATED FILE. Do not edit.` header, optionally prefixed by a `prelude` for per-runtime directives the source must not carry — e.g. the edge `render.tsx` JSX pragma) and `block` (sentinel-delimited region, e.g. the registries in `src/lib/capabilities.ts` / `src/lib/entitlements.ts`). `npm run sync:mirrors` regenerates every target from its source; `npm run sync:mirrors:check` fails CI on drift. **Never hand-edit a generated target or block** — if a file opens with the GENERATED stamp, edit its `source` and regenerate. Two dual-homed pairs are deliberately NOT in the manifest and stay hand-maintained: `src/lib/hireOrders/types.ts` (structural, five files combined into one) and the hire-order consent text (`SignHireOrderDialog.tsx` / `generate-hire-orders/index.ts`) |
| `src/lib/entitlements.ts` | Per-org module entitlements registry: `FeatureKey`, `FEATURE_REGISTRY`, `enabledFeatures`/`isFeatureEnabled`. This is the SOURCE for the sentinel-delimited block in `supabase/functions/_shared/entitlements.ts` (the two runtimes can't share an import): edit here, then run `npm run sync:mirrors` to regenerate the block, never hand-edit it in the target. The SQL twin `public.is_feature_enabled()` is not covered by the generator, so keep it in sync by hand in the same commit |
| `src/lib/capabilities.ts` | Per-org **capabilities** ("user group rights") registry: `CAPABILITY_DEFS` (role x action grants), `resolveCapability` (lock → org override → platform default → registry default), group helpers. Distinct from entitlements: a module says a feature *exists*, a capability says who may *use* it. The sentinel-delimited registry block is the SOURCE for the same block in `supabase/functions/_shared/capabilities.ts`: edit here, then run `npm run sync:mirrors` to regenerate it, never hand-edit it in the target. `public.capability_default()` is the SQL twin (guarded by `capabilityDefaultsSql.test.ts`) and is not covered by the generator, so keep it in sync by hand. UI reads it via `useCan(action)` (`src/hooks/useCapabilities.ts`) |
| `src/lib/orgKind.ts` | Per-org workspace-type registry: `OrgKind`, `ORG_KINDS`, `ORG_KIND_LABELS`, `VOCABULARY` vocabulary tables. SOURCE for the sentinel-delimited block mirrored into `supabase/functions/_shared/orgKind.ts` via `npm run sync:mirrors` |
| `src/lib/trust/facts.ts` | Trust Center claim tables (visibility matrix, subprocessors, retention, controls, documents). **Every string must be traceable to code in this repo or a published artefact.** Source for `public/trust.json` via `scripts/build-trust-json.mjs`, which the landing page's `/trust` route fetches — the same cross-repo pattern as `changelog.json`. `facts.privacy.test.ts` diffs the retention + subprocessor tables against `docs/legal/privacy-policy.en.md`; `capabilityInventory.test.ts` pins the printed counts to `CAPABILITY_DEFS`. Regenerate with `npm run sync:mirrors` |
| `src/integrations/supabase/types.ts` | Auto-generated DB types — read only |
| `src/features/auth/AuthContext.tsx` | Auth state, org-scoped role helpers, `currentOrg`/`orgs`/`switchOrg`, `isSuperAdmin` |
| `src/features/auth/resetPassword.ts` | Pure helpers for reset-password flow (hash parse, redirect safety, schema) |
| `src/features/consent/ConsentContext.tsx` | GDPR consent state (analytics / sessionReplay / errorTracking) |
| `src/features/editor/EditorContext.tsx` | Editor mode state, page access and column/permission config (super-admin only) |
| `src/data/settings.ts` | `resolveOrgSetting` / `upsertOrgSetting` — org-aware settings resolver (frontend) |
| `src/data/platform.ts` | Super-admin data access: `fetchAllOrgs`, `provisionOrg`, `fetchPlatformOrgStats`, platform admin CRUD |
| `src/data/platformUsers.ts` | Super-admin cross-org user directory + membership/artist-link/manage-user data access, backing the Platform → Users tab (`platform-list-users`/`platform-manage-user`) |
| `src/data/authLinks.ts` | `requestLoginLink` — magic-link login data access (`send-login-link`) |
| `src/data/profiles.ts` | `fetchMyProfile` / `updateMyProfile` / `updateMyPassword` |
| `src/data/members.ts` | `fetchOrgMembers` / `removeOrgMember` (via `list_org_members` / `remove_org_member` RPCs) |
| `src/hooks/` | All domain hooks — reuse before writing new queries |
| `src/types/index.ts` | Domain type extensions on top of Supabase types |
| `supabase/functions/_shared/settings.ts` | `resolveOrgSetting` + `getActiveOrgs` — org-aware settings for edge functions |
| `supabase/functions/_shared/database.types.ts` | Generated from `src/integrations/supabase/types.ts` by `npm run sync:mirrors` (`scripts/mirrors.manifest.json`); `npm run sync:mirrors:check` enforces it in CI. Never hand-edit; regenerate after `types.ts` changes |
| `supabase/functions/_shared/auth.ts` | `requireRole` / `requireOrgRole` / `requireSuperAdmin` / `requireCronOrRole` |
| `supabase/functions/provision-org/index.ts` | Atomic org creation + catalog seed + first-admin invite (super-admin) |
| `supabase/functions/send-offer-digest/index.ts` | Daily offer digest (Berlin 19:00 gate) |
| `supabase/functions/send-confirmation-digest/index.ts` | Daily confirmation digest (Berlin 20:00 gate) |
| `supabase/functions/airtable-poll/index.ts` | Org-aware Airtable → show_dates sync (per-org Vault key) |
| `supabase/functions/open-offer-tier/index.ts` | Creates suggested bookings for a date/tier |
| `supabase/functions/tier-at-risk-watcher/index.ts` | In-app notification when a tier can no longer fill before deadline |
| `supabase/functions/delete-my-account/index.ts` | Authenticated account self-deletion: last-admin guard → `anonymize_user` → `auth.admin.deleteUser` |
| `src/data/account.ts` | `exportMyData` / `deleteMyAccount` |
| `src/data/notificationPreferences.ts` | `fetchMyNotificationPreferences` / `updateMyNotificationPreferences` |
| `docs/system-map.md` | Automation engine system map: every trigger → function → data → side effect, with the DB guards. Mirrored by `src/data/systemMap.ts` (the in-app Settings → Documentation → System Map canvas); update both in the same PR as any automation change |

## i18n rollout status

- The language setting is global (account menu → `src/features/i18n/LanguageContext.tsx`), defaults to the browser language, and persists to localStorage. Rolling i18n across the rest of the app UI is incremental, one namespace per domain behind `fallbackLng` — see `docs/superpowers/specs/2026-08-14-i18n-and-help-page-design.md`.
- **Phase 2 (in progress): per-domain namespaces beyond shell chrome.** The `dashboard` namespace is the first domain migrated. `src/lib/dashboard/stageChain.ts` and `moduleOnboarding.ts` still return hardcoded English copy on purpose — that content is deferred to a future `onboarding` namespace shared with the bookings and hire-orders setup rails, rather than migrated piecemeal per module. The whole language switcher, including German, is gated behind the `language_packages` entitlement (`src/lib/entitlements.ts`), which ships DARK: `defaultEnabled: false`, so a fresh org runs English-only until a super-admin turns it on for that org (Platform → Organizations). `AppLayout` force-resets the runtime to English whenever the entitlement is off, so translated strings never leak to an org that hasn't been granted the module.
