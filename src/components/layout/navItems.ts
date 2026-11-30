import { CalendarCheck, BookOpen, Clock, Settings, MessageSquare, Users, Building2, Theater, FileSignature, HelpCircle, Rocket } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ROUTES, type AppRole } from '@/config/app.config';
import type { FeatureKey } from '@/lib/entitlements';

export type NavSection = 'workspace' | 'catalog' | 'system';
export type NavBadge = 'needsYou' | 'openOffers' | 'awaitingCountersign';

/** i18n keys (common namespace) for nav labels. AppLayout resolves them via t(),
 *  falling back to the English `label`. */
export type NavLabelKey =
  | 'nav.getRunning' | 'nav.dashboard' | 'nav.bookings' | 'nav.hireOrders' | 'nav.availability'
  | 'nav.chats' | 'nav.help' | 'nav.productions' | 'nav.artists'
  | 'nav.settings' | 'nav.platform';

export interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
  /** i18n key for the label; resolved at render via t(item.labelKey) ?? label. */
  labelKey?: NavLabelKey;
  section: NavSection;
  badge?: NavBadge;
  roles?: string[];
  superAdmin?: boolean;
  /** Gate this item behind an org entitlement (Task 4's FEATURE_REGISTRY). */
  feature?: FeatureKey;
}

// Section header labels are resolved from the i18n `common.nav.*` catalog in
// AppLayout (t(SECTION_KEY[section])); there is no separate English map here.
const SECTION_ORDER: NavSection[] = ['workspace', 'catalog', 'system'];

export const NAV_ITEMS: NavItem[] = [
  { to: ROUTES.GET_RUNNING, icon: Rocket, label: 'Get running', labelKey: 'nav.getRunning', section: 'workspace', roles: ['admin', 'producer'] },
  { to: ROUTES.DASHBOARD, icon: CalendarCheck, label: 'Dashboard', labelKey: 'nav.dashboard', section: 'workspace' },
  { to: ROUTES.BOOKINGS, icon: BookOpen, label: 'Dates', labelKey: 'nav.bookings', section: 'workspace', roles: ['admin', 'producer'], badge: 'needsYou' },
  { to: ROUTES.HIRE_ORDERS, icon: FileSignature, label: 'Hire orders', labelKey: 'nav.hireOrders', section: 'workspace', roles: ['admin', 'producer'], feature: 'hire_orders', badge: 'awaitingCountersign' },
  { to: ROUTES.AVAILABILITY, icon: Clock, label: 'Availability', labelKey: 'nav.availability', section: 'workspace', roles: ['artist'], feature: 'booking_flow', badge: 'openOffers' },
  { to: ROUTES.CHATS, icon: MessageSquare, label: 'Chats', labelKey: 'nav.chats', section: 'workspace' },
  { to: ROUTES.PRODUCTIONS, icon: Theater, label: 'Productions', labelKey: 'nav.productions', section: 'catalog', roles: ['admin', 'producer'] },
  { to: ROUTES.ARTISTS, icon: Users, label: 'Artists', labelKey: 'nav.artists', section: 'catalog', roles: ['admin', 'producer'] },
  { to: ROUTES.HELP, icon: HelpCircle, label: 'Help', labelKey: 'nav.help', section: 'system' },
  { to: ROUTES.SETTINGS, icon: Settings, label: 'Settings', labelKey: 'nav.settings', section: 'system', roles: ['admin', 'producer'] },
  { to: ROUTES.PLATFORM, icon: Building2, label: 'Platform', labelKey: 'nav.platform', section: 'system', superAdmin: true },
];

/** A nav item resolved for one viewer. `locked` means "show it, grayed and inert":
 *  the org does not have the module, but hiding it entirely leaves members unable
 *  to tell the module exists. Super-admins are not locked (they administer
 *  entitlements, and ProtectedRoute lets them through to the off-state page),
 *  except while previewing another user or any specific role via the editor
 *  "view as" toolbar, when they see that perspective's locks. See isImpersonating. */
export type VisibleNavItem = NavItem & { locked: boolean };

export interface NavSectionGroup<T extends NavItem = NavItem> { section: NavSection; items: T[]; }

/** Group already role-filtered items by section, in fixed order, dropping empty sections. */
export function groupNavBySections<T extends NavItem>(items: T[]): NavSectionGroup<T>[] {
  return SECTION_ORDER
    .map((section) => ({ section, items: items.filter((i) => i.section === section) }))
    .filter((g) => g.items.length > 0);
}

/** Base nav visibility (before editor view-as styling). */
export function visibleNavItems(
  items: NavItem[],
  ctx: {
    isEditorMode: boolean;
    isRealAdmin: boolean;
    isSuperAdmin: boolean;
    hasRole: (r: string) => boolean;
    enabledFeatures: Set<string>;
    entitlementsLoading: boolean;
    impersonating?: boolean;
    /** Active org is a sales demo org: the Get running onboarding item is hidden. */
    isDemoOrg?: boolean;
  },
): VisibleNavItem[] {
  // Entitlement no longer HIDES an item, it LOCKS it: a member who cannot use a
  // module should still be able to see that it exists. Super-admins are not
  // locked (consistent with ProtectedRoute exempting them from the route-level
  // feature gate), except while previewing another user via view-as (see the
  // lock closure below). While entitlements are still loading, fail OPEN (never lock)
  // so an entitled org doesn't see the item flash locked for one round-trip,
  // matching ProtectedRoute and HireOrdersPage's fail-open loading behavior.
  // Role gating below is unchanged and still hides outright.
  const lock = (item: NavItem): VisibleNavItem => ({
    ...item,
    // Super-admins are normally never locked, but a super-admin previewing another
    // user or any specific role via the editor "view as" toolbar should see that
    // perspective's locks.
    locked: !ctx.entitlementsLoading && !!item.feature
      && (!ctx.isSuperAdmin || !!ctx.impersonating)
      && !ctx.enabledFeatures.has(item.feature),
  });

  // Demo orgs never show the Get running item (their board is never complete).
  const demoHidden = (item: NavItem) => !!ctx.isDemoOrg && item.to === ROUTES.GET_RUNNING;

  if (ctx.isEditorMode && ctx.isRealAdmin) {
    return items.filter((i) => (!i.superAdmin || ctx.isSuperAdmin) && !demoHidden(i)).map(lock);
  }
  return items
    .filter((item) => {
      if (demoHidden(item)) return false;
      if (item.superAdmin) return ctx.isSuperAdmin;
      if (!item.roles) return true;
      return item.roles.some((r) => ctx.hasRole(r));
    })
    .map(lock);
}

/**
 * Should this item read as "hidden for the previewed perspective" in editor mode?
 * When true the sidebar dims it and stamps an EyeOff, so a super-admin previewing
 * a role/user can see which entries that perspective would NOT have — without the
 * item actually disappearing (view-as never removes items, only annotates them).
 *
 * Two independent gates decide real visibility, so both are checked here:
 *  - `superAdmin` items are visible ONLY to super-admins. No previewable perspective
 *    is ever a super-admin — `viewAsRole` is an AppRole (admin/producer/artist) and
 *    `viewAsUser` carries only org roles — so any active preview hides them. Missing
 *    this axis is why Platform never dimmed (it has no `roles`, only `superAdmin`).
 *  - `roles` items are visible to those roles; an item with neither gate (Dashboard,
 *    Chats) is universal and never dimmed.
 */
export function isHiddenForViewAs(
  item: NavItem,
  ctx: { isEditorMode: boolean; viewAsRole: AppRole | null; viewAsUser: { roles: AppRole[] } | null },
): boolean {
  if (!ctx.isEditorMode) return false;
  const impersonating = !!ctx.viewAsUser || ctx.viewAsRole !== null;
  if (item.superAdmin) return impersonating;
  if (!item.roles) return false;
  if (ctx.viewAsUser) return !item.roles.some((r) => ctx.viewAsUser!.roles.includes(r as AppRole));
  if (ctx.viewAsRole === null) return false;
  return !item.roles.includes(ctx.viewAsRole);
}
