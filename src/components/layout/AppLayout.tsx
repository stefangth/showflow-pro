import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { NavLink, Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { isImpersonating } from '@/features/auth/orgRoles';
import { ROUTES, roleLabel } from '@/config/app.config';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Token } from '@/components/ui/token';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IconTooltip } from '@/components/common/IconTooltip';
import { Settings, LogOut, Bell, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, EyeOff, User, Lock, Check, Languages } from 'lucide-react';
import { NAV_ITEMS, visibleNavItems, groupNavBySections, isHiddenForViewAs, type NavLabelKey } from '@/components/layout/navItems';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/features/i18n/LanguageContext';
import { VocabularyBridge } from '@/features/i18n/VocabularyBridge';
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES, loadStoredLang } from '@/i18n/config';
import i18n from '@/i18n';
import { cn } from '@/lib/utils';
import { useSettingsWarnings } from '@/hooks/useSettingsWarnings';
import { useEditorConfig } from '@/features/editor/EditorContext';
import { EditorToolbar, EditorModeToggle, EditorPageBadge } from '@/features/editor/EditorToolbar';
import { StageMark } from '@/components/brand/StageMark';
import { BrandWordmark } from '@/components/brand/BrandWordmark';
import { OrgSwitcher } from '@/components/layout/OrgSwitcher';
import { Eyebrow } from '@/components/ui/eyebrow';
import { NotificationsList } from '@/components/layout/NotificationsList';
import { AutopilotStatusCard } from '@/components/layout/AutopilotStatusCard';
import { DemoBadge } from '@/components/demo/DemoBadge';
import { DemoBar } from '@/components/demo/DemoBar';
import { DemoSpotlight } from '@/components/demo/DemoSpotlight';
import { SampleBanner } from '@/components/sample/SampleBanner';
import { StatusPill } from '@/components/ui/status-pill';
import { isSampleOrg } from '@/lib/sample';
import { DemoModeToggle } from '@/components/demo/DemoModeToggle';
import { DemoScriptRail } from '@/components/demo/DemoScriptRail';
import { ThemeToggle } from '@/components/layout/ThemeToggle';
import { useNotifications } from '@/hooks/useNotifications';
import { useNavCounts } from '@/hooks/useNavCounts';
import { useRecordDetectedTimeZone, useViewerTimeZoneBridge } from '@/hooks/useTimeZones';
import { useViewerFormatBridge } from '@/hooks/useDateFormat';
import { useMyProfile } from '@/hooks/useMyProfile';
import { useEntitlements, useFeature } from '@/hooks/useEntitlements';
import { isDemoOrg } from '@/features/demo/demoAccess';
import { DEMO_OPEN_NOTIFICATIONS_EVENT } from '@/lib/demo/events';
import { useGetRunningNavVisible } from '@/hooks/useGetRunningNavVisible';
import { useSidebarCollapsed } from '@/hooks/useSidebarCollapsed';
import { SIDEBAR_SHORTCUT_KEY, useSidebarShortcut } from '@/hooks/useSidebarShortcut';
import { toast } from 'sonner';
import type { AppRole } from '@/types';
import { anchorProps } from '@/lib/demo/anchors';
import { PageBreadcrumbProvider, usePageCrumbs } from '@/components/layout/pageBreadcrumb';

interface AppLayoutProps {
  children: React.ReactNode;
}

const ROUTE_TO_LABEL: Record<string, string> = Object.fromEntries(NAV_ITEMS.map((i) => [i.to, i.label]));
const ROUTE_TO_LABELKEY: Record<string, NavLabelKey | undefined> = Object.fromEntries(NAV_ITEMS.map((i) => [i.to, i.labelKey]));
const SECTION_KEY = { workspace: 'nav.workspace', catalog: 'nav.catalog', system: 'nav.system' } as const;

// Last-known `language_packages` entitlement, cached so the force-English guard below has an
// answer during the entitlements-loading window. `useFeature` reports the registry default
// (false) while the query is loading, which without this cache would force English on first
// paint and then flip an *entitled* org back to its stored language once the query settles,
// a visible flash on every load. The cache defaults to "not entitled" (absent), so a dark or
// never-seen org still gets the ship-dark English default during load; only an org confirmed
// entitled on a prior load skips the force and shows its stored language immediately.
export const LANG_PACK_CACHE_KEY = 'showflow.langpack.v1';
function readLangPackCache(): boolean {
  try { return localStorage.getItem(LANG_PACK_CACHE_KEY) === '1'; } catch { return false; }
}
function writeLangPackCache(enabled: boolean): void {
  try { localStorage.setItem(LANG_PACK_CACHE_KEY, enabled ? '1' : '0'); } catch { /* private mode / disabled */ }
}

export default function AppLayout(props: AppLayoutProps) {
  return (
    <PageBreadcrumbProvider>
      <AppShell {...props} />
    </PageBreadcrumbProvider>
  );
}

function AppShell({ children }: AppLayoutProps) {
  const { user, signOut, roles, hasRole, viewAsRole, viewAsUser, isSuperAdmin, currentOrg } = useAuth();
  const { isEditorMode } = useEditorConfig();
  const { t } = useTranslation('common');
  const { lang, setLang } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [railCollapsed, setCollapsed] = useSidebarCollapsed();
  const toggleRail = () => setCollapsed(!railCollapsed);
  useSidebarShortcut(toggleRail);
  const railToggleLabel = railCollapsed ? t('sidebar.expand') : t('sidebar.collapse');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const { hasAnyWarning } = useSettingsWarnings();
  const { data: notifications = [] } = useNotifications();
  const { data: myProfile } = useMyProfile();
  const navCounts = useNavCounts();
  useRecordDetectedTimeZone();
  useViewerTimeZoneBridge();
  useViewerFormatBridge();
  const { features, isLoading: entitlementsLoading } = useEntitlements();
  const languagePacksEnabled = useFeature('language_packages');
  const getRunningNavVisible = useGetRunningNavVisible();
  const pageCrumbs = usePageCrumbs();
  /** The nav label for a route, translated when the nav item has a key. */
  const routeLabel = (path: string): string | undefined =>
    ROUTE_TO_LABELKEY[path] ? t(ROUTE_TO_LABELKEY[path]!) : ROUTE_TO_LABEL[path];

  // The account-menu Popover lives only in the expanded sidebar. Reset its open
  // state when collapsing so it doesn't auto-pop on the next expand. Adjust-during-
  // render on the collapse transition instead of a setState-in-effect.
  const [prevCollapsed, setPrevCollapsed] = useState(railCollapsed);
  if (railCollapsed !== prevCollapsed) {
    setPrevCollapsed(railCollapsed);
    if (railCollapsed) setProfileMenuOpen(false);
  }

  // language_packages ships dark: force the runtime to English unless the org is entitled,
  // WITHOUT touching the user's stored language (so a later entitlement flip restores it).
  // During the entitlements-loading window `useFeature` reports the registry default (false),
  // so we consult the cached last-known decision instead of forcing English on an entitled
  // org every load. Absent cache = not entitled = the ship-dark English default. Display-only.
  useLayoutEffect(() => {
    const entitled = entitlementsLoading ? readLangPackCache() : languagePacksEnabled;
    if (!entitlementsLoading) writeLangPackCache(languagePacksEnabled);
    if (!entitled) {
      if (i18n.language !== 'en') void i18n.changeLanguage('en');
      return;
    }
    const stored = loadStoredLang();
    if (stored && i18n.language !== stored) void i18n.changeLanguage(stored);
  }, [languagePacksEnabled, entitlementsLoading]);

  // Demo cue "Drop notifications" opens the bell so the prospect sees the rows land.
  // Demo orgs only: a stray dispatch can never pop the bell on a real customer org.
  // A self-opened bell skips Radix's auto-focus: a focus ring on "Mark all read" would read
  // as a prompt to the prospect watching. A click-opened bell still focuses as usual.
  const inDemoOrg = isDemoOrg(currentOrg);
  const notifOpenedByDemo = useRef(false);
  // Mirrors notifOpen for the window listener (which can't see fresh state). Every open and
  // close goes through changeNotifOpen, so a close by any path also clears the demo flag:
  // a stale flag would make the next click-open skip its auto-focus.
  const notifOpenRef = useRef(false);
  const changeNotifOpen = (next: boolean) => {
    notifOpenRef.current = next;
    if (!next) notifOpenedByDemo.current = false;
    setNotifOpen(next);
  };
  useEffect(() => {
    if (!inDemoOrg) return;
    const open = () => {
      // Already open: no auto-focus event will fire to consume the flag, so don't set it.
      if (notifOpenRef.current) return;
      notifOpenedByDemo.current = true;
      notifOpenRef.current = true;
      setNotifOpen(true);
    };
    window.addEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, open);
    return () => window.removeEventListener(DEMO_OPEN_NOTIFICATIONS_EVENT, open);
  }, [inDemoOrg]);

  const isRealAdmin = roles.includes('admin');
  const unreadCount = notifications.filter(n => !n.read).length;

  const displayName = (myProfile?.display_name?.trim() || user?.email?.split('@')[0] || 'Account');
  const initials = displayName.slice(0, 2).toUpperCase();
  const primaryRole = roles[0];
  const roleText = primaryRole
    ? roleLabel(primaryRole)
    : (isSuperAdmin ? 'Super Admin' : 'No role');
  const profileSubtitle = currentOrg ? `${roleText} · ${currentOrg.name}` : roleText;

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate(ROUTES.LOGIN);
    } catch {
      toast.error('Sign out failed — please try again.');
    }
  };

  // The retired Get running board drops its own nav item once complete + dismissed
  // (useGetRunningNavVisible), rather than teaching visibleNavItems/NAV_ITEMS about a
  // per-person localStorage dismissal that every other static nav-visibility rule has
  // no notion of.
  const navItemsForViewer = getRunningNavVisible ? NAV_ITEMS : NAV_ITEMS.filter((i) => i.to !== ROUTES.GET_RUNNING);
  const filteredNav = visibleNavItems(navItemsForViewer, { isEditorMode, isRealAdmin, isSuperAdmin, hasRole: (r) => hasRole(r as AppRole), enabledFeatures: features, entitlementsLoading, impersonating: isImpersonating({ isSuperAdmin, roles, viewAsRole, viewAsUser }), isDemoOrg: isDemoOrg(currentOrg) });
  const navGroups = groupNavBySections(filteredNav);

  // A function of `collapsed`: the desktop aside follows the remembered rail state, while the
  // phone drawer always renders the full, labelled sidebar.
  const renderSidebar = (collapsed: boolean) => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-3.5 py-4 border-b-[0.5px] border-sidebar-border">
        <StageMark variant="mark" size={32} className="shrink-0" />
        {!collapsed && <BrandWordmark className="flex-1" />}
      </div>

      {/* Org switcher */}
      <div className="px-2 py-2 border-b-[0.5px] border-sidebar-border">
        <OrgSwitcher collapsed={collapsed} />
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {navGroups.map(group => (
          <div key={group.section} className="space-y-0.5">
            {!collapsed && (
              <Eyebrow section className="px-2.5 pb-1 text-muted-foreground">
                {t(SECTION_KEY[group.section])}
              </Eyebrow>
            )}
            {group.items.map(item => {
              const showWarningDot = item.to === ROUTES.SETTINGS && hasAnyWarning;
              const hiddenForRole = isHiddenForViewAs(item, { isEditorMode, viewAsRole, viewAsUser });
              const badgeCount = item.badge ? navCounts[item.badge] : 0;
              if (item.locked) {
                return (
                  <div
                    key={item.to}
                    aria-disabled="true"
                    title={`${item.label} is not enabled for this organization`}
                    className="flex cursor-not-allowed items-center gap-2.5 rounded-field px-2.5 py-2 text-control font-medium text-muted-foreground/50"
                  >
                    <span className="relative shrink-0">
                      <item.icon className="h-[14px] w-[14px]" />
                    </span>
                    {!collapsed && (
                      <span className="flex flex-1 items-center gap-2 min-w-0">
                        <span className="truncate">{item.labelKey ? t(item.labelKey) : item.label}</span>
                        <Lock className="ml-auto h-3 w-3 shrink-0" />
                      </span>
                    )}
                  </div>
                );
              }
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  {...(item.to === ROUTES.HIRE_ORDERS ? anchorProps('nav.contracts') : {})}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-field px-2.5 py-2 text-control font-medium transition-colors',
                      hiddenForRole ? 'opacity-40' : '',
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground font-semibold'
                        : 'text-sidebar-foreground/70 hover:bg-hover-tint hover:text-sidebar-foreground'
                    )
                  }
                >
                  <span className="relative shrink-0">
                    <item.icon className="h-[14px] w-[14px]" />
                    {/* One corner dot. Warning (destructive) wins over the collapsed
                        count dot (primary) so a config warning is never painted over. */}
                    {(showWarningDot || (collapsed && badgeCount > 0)) && (
                      <span
                        className={cn(
                          'absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full ring-2 ring-background',
                          showWarningDot ? 'bg-destructive' : 'bg-primary',
                        )}
                      />
                    )}
                    {hiddenForRole && !collapsed && (
                      <EyeOff className="absolute -bottom-1 -right-1 h-2.5 w-2.5 text-muted-foreground" />
                    )}
                  </span>
                  {!collapsed && (
                    <span className="flex items-center gap-2 flex-1 min-w-0">
                      <span className="truncate">{item.labelKey ? t(item.labelKey) : item.label}</span>
                      {badgeCount > 0 && (
                        <span className="ml-auto shrink-0 rounded-full bg-sidebar-accent px-1.5 py-px text-eyebrow font-semibold tabular-nums text-sidebar-accent-foreground">
                          {badgeCount}
                        </span>
                      )}
                      {showWarningDot && (
                        <span className="ml-auto h-1.5 w-1.5 rounded-full bg-destructive shrink-0" />
                      )}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      {!collapsed && <AutopilotStatusCard />}

      {/* User / profile card */}
      <div className="border-t-[0.5px] border-sidebar-border p-2">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <Avatar className="h-8 w-8">
              <AvatarFallback seed={user?.email ?? ''}>{initials}</AvatarFallback>
            </Avatar>
            <IconTooltip label="Profile" side="right">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-sidebar-foreground/70"
                onClick={() => navigate(ROUTES.PROFILE)}
                aria-label="Profile"
              >
                <User className="h-[14px] w-[14px]" />
              </Button>
            </IconTooltip>
            <IconTooltip label="Sign out" side="right">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-sidebar-foreground/70"
                onClick={handleSignOut}
                aria-label="Sign out"
              >
                <LogOut className="h-[14px] w-[14px]" />
              </Button>
            </IconTooltip>
          </div>
        ) : (
          <div className="rounded-card border border-sidebar-border px-2.5 py-2">
            <div className="flex items-center gap-2.5">
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarFallback seed={user?.email ?? ''}>{initials}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-control font-semibold leading-tight truncate">{displayName}</p>
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-eyebrow text-muted-foreground leading-tight truncate">{profileSubtitle}</p>
                  {isSampleOrg(currentOrg) && <StatusPill tone="neutral">{t('pill', { ns: 'sample' })}</StatusPill>}
                </div>
              </div>
              <Popover open={profileMenuOpen} onOpenChange={setProfileMenuOpen}>
                <IconTooltip label="Account menu" side="top">
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-sidebar-foreground/60 hover:text-sidebar-foreground" aria-label="Account menu">
                      <Settings className="h-[15px] w-[15px]" />
                    </Button>
                  </PopoverTrigger>
                </IconTooltip>
                <PopoverContent align="end" side="top" sideOffset={8} className="w-52 p-1">
                  {languagePacksEnabled && (
                    <>
                      <Eyebrow section className="px-2.5 pb-1 pt-1.5 text-muted-foreground">
                        {t('account.language')}
                      </Eyebrow>
                      {SUPPORTED_LANGUAGES.map((code) => (
                        <button
                          key={code}
                          className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-control text-foreground hover:bg-hover-tint transition-colors"
                          onClick={() => { setLang(code); setProfileMenuOpen(false); }}
                          aria-pressed={lang === code}
                        >
                          <Languages className="h-[14px] w-[14px]" />
                          <span className="flex-1 text-left">{LANGUAGE_LABELS[code]}</span>
                          {lang === code && <Check className="h-[14px] w-[14px] text-accent-600" />}
                        </button>
                      ))}
                      <div className="my-1 h-px bg-border" />
                    </>
                  )}
                  <button
                    className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-control text-foreground hover:bg-hover-tint transition-colors"
                    onClick={() => { setProfileMenuOpen(false); navigate(ROUTES.PROFILE); }}
                  >
                    <User className="h-[14px] w-[14px]" /> {t('account.profile')}
                  </button>
                  <button
                    className="flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-control text-foreground hover:bg-hover-tint transition-colors"
                    onClick={() => { setProfileMenuOpen(false); handleSignOut(); }}
                  >
                    <LogOut className="h-[14px] w-[14px]" /> {t('account.signOut')}
                  </button>
                </PopoverContent>
              </Popover>
            </div>
            {viewAsRole && isEditorMode && !viewAsUser && (
              <Badge variant="outline" className="mt-2 border-warning text-warning">
                Viewing as: {roleLabel(viewAsRole)}
              </Badge>
            )}
            {viewAsUser && isEditorMode && (
              <div className="mt-2 space-y-0.5">
                <Badge variant="outline" className="border-warning text-warning">
                  Viewing as: {viewAsUser.roles.map((role) => roleLabel(role)).join(', ') || 'no role'}
                </Badge>
                <Token className="block text-eyebrow text-warning truncate">{viewAsUser.email}</Token>
              </div>
            )}
            <DemoBadge />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <VocabularyBridge />
      {/* Desktop sidebar */}
      <aside
        className={cn(
          'hidden md:flex flex-col border-r-[0.5px] border-sidebar-border bg-sidebar transition-all duration-300 shrink-0',
          railCollapsed ? 'w-[68px]' : 'w-[220px]'
        )}
      >
        {renderSidebar(railCollapsed)}
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-[var(--veil)]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[220px] h-full bg-sidebar shadow-elev3">
            {renderSidebar(false)}
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar — 52 px */}
        <header className="flex items-center gap-3 h-[52px] px-6 border-b-[0.5px] border-border bg-background shrink-0">
          <button
            className="md:hidden p-1 -ml-1 rounded-control hover:bg-hover-tint transition-colors"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="h-5 w-5" />
          </button>
          {/* Desktop sidebar toggle: the left end of the top bar, where phones keep the
              menu button (Stefan, design D1). `[` does the same from anywhere. */}
          <IconTooltip
            className="hidden md:inline-flex -ml-1"
            label={
              <span className="flex items-center gap-2">
                {railToggleLabel}
                <kbd className="rounded-chip border border-border px-1 font-sans text-eyebrow text-muted-foreground">
                  {SIDEBAR_SHORTCUT_KEY}
                </kbd>
              </span>
            }
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleRail}
              aria-label={railToggleLabel}
              aria-keyshortcuts={SIDEBAR_SHORTCUT_KEY}
            >
              {railCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          </IconTooltip>
          <div className="md:hidden flex items-center gap-2">
            <StageMark variant="mark" size={24} />
            <BrandWordmark />
          </div>

          {/* Breadcrumb: the current page's path. Shown from the small breakpoint up, so a
              narrower window still says where you are (Stefan, 2026-12-17); a phone keeps
              the brand only. A page deeper than the nav (a run of show) names its parent
              and itself through usePageBreadcrumb. */}
          <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-control min-w-0">
            {location.pathname === ROUTES.DASHBOARD ? (
              <span aria-current="page" className="font-medium text-foreground">{t('nav.dashboard')}</span>
            ) : (
              <>
                <Link
                  to={ROUTES.DASHBOARD}
                  className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {t('breadcrumb.home')}
                </Link>
                {pageCrumbs ? (
                  <>
                    {pageCrumbs.parentRoute && pageCrumbs.parentRoute !== ROUTES.DASHBOARD && routeLabel(pageCrumbs.parentRoute) && (
                      <>
                        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                        <Link
                          to={pageCrumbs.parentRoute}
                          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {routeLabel(pageCrumbs.parentRoute)}
                        </Link>
                      </>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                    <span aria-current="page" className="truncate font-medium text-foreground">{pageCrumbs.current}</span>
                  </>
                ) : (
                  routeLabel(location.pathname) && (
                    <>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                      <span aria-current="page" className="truncate font-medium text-foreground">
                        {routeLabel(location.pathname)}
                      </span>
                    </>
                  )
                )}
              </>
            )}
          </nav>

          <div className="flex-1" />
          <div className="flex items-center gap-1">
            <DemoModeToggle />

            <EditorModeToggle />

            <ThemeToggle />

            {/* Notification bell — wired to NotificationsList popover */}
            <Popover
              open={notifOpen}
              onOpenChange={changeNotifOpen}
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" className="relative" aria-label="Notifications" {...anchorProps('nav.bell')}>
                      <Bell className="h-[18px] w-[18px]" />
                      {unreadCount > 0 && (
                        <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-primary ring-2 ring-background" />
                      )}
                    </Button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">Notifications</TooltipContent>
              </Tooltip>
              <PopoverContent
                align="end"
                sideOffset={8}
                className="w-80 p-0"
                onOpenAutoFocus={(e) => {
                  if (!notifOpenedByDemo.current) return;
                  notifOpenedByDemo.current = false;
                  e.preventDefault();
                }}
              >
                <NotificationsList onNavigate={() => changeNotifOpen(false)} />
              </PopoverContent>
            </Popover>
          </div>
        </header>

        {/* Demo mode control bar */}
        <DemoBar />
        {/* Points the shared window at a scene's spot or a cue's rows; demo orgs only. */}
        <DemoSpotlight />

        {/* Shared sample workspace banner */}
        <SampleBanner />

        {/* Editor toolbar */}
        <EditorToolbar />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <EditorPageBadge />
          {children}
        </main>
      </div>

      {/* Docked "demo script" rail — self-gates on isDemoOrg, so it renders nothing
          (and reserves no layout space) outside a demo org. */}
      <DemoScriptRail />
    </div>
  );
}
