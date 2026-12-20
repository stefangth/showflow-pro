import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { partialMock } from "@/test/castHelpers";
import type { User } from "@supabase/supabase-js";
import i18n from "@/i18n";
import { STORAGE_KEY } from "@/i18n/config";
import { useLanguage } from "@/features/i18n/LanguageContext";
import type { FeatureKey } from "@/lib/entitlements";

// AppLayout composes a large shell (nav, org switcher, editor toolbar, theme toggle,
// profile menu) around the one behavior this test exists to pin: the notifications
// bell Popover must close when NotificationsList reports a navigation, or a stale
// popover is left open over the destination page. Every subsystem that behavior
// doesn't touch is stubbed, following the same "AppLayout is heavy" precedent
// ProtectedRoute.test.tsx already established (it stubs AppLayout wholesale rather
// than mount it for an unrelated assertion) — here AppLayout itself is under test,
// so its OWN heavy siblings are what get stubbed instead.

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
import { useAuth } from "@/features/auth/AuthContext";

vi.mock("@/features/editor/EditorContext", () => ({
  useEditorConfig: () => ({ isEditorMode: false, pageAccess: {} }),
}));

vi.mock("@/hooks/useSettingsWarnings", () => ({
  useSettingsWarnings: () => ({ hasAnyWarning: false }),
}));
vi.mock("@/hooks/useNotifications", () => ({
  useNotifications: () => ({ data: [] }),
}));
vi.mock("@/hooks/useNavCounts", () => ({
  useNavCounts: () => ({ needsYou: 0, openOffers: 0, awaitingCountersign: 0 }),
}));
vi.mock("@/hooks/useMyProfile", () => ({
  useMyProfile: () => ({ data: undefined }),
}));
vi.mock("@/hooks/useEntitlements", () => ({
  useEntitlements: vi.fn(() => ({ features: new Set<FeatureKey>(), isLoading: false })),
  useFeature: vi.fn(() => false),
}));
import { useEntitlements, useFeature } from "@/hooks/useEntitlements";

/** Seed the language_packages gate (and keep the base useEntitlements() shape stable
 *  for the rest of the shell, e.g. nav-item gating) for a single test. */
function mockEntitlements(languagePacksEnabled: boolean) {
  vi.mocked(useEntitlements).mockReturnValue({ features: new Set<FeatureKey>(), isLoading: false });
  vi.mocked(useFeature).mockReturnValue(languagePacksEnabled);
}

// File-scope default so a test inserted between/after the describe blocks below can't
// silently inherit whatever mockReturnValue the previous describe block's beforeEach (or
// a stray test) last set on these shared vi.fn() mocks — every test starts from the same
// "gate off" baseline unless it opts in via mockEntitlements(true).
beforeEach(() => {
  // jsdom's matchMedia never matches, which reads as a narrow window and collapses the
  // sidebar; these tests use the account menu that lives in the expanded one.
  window.localStorage.setItem("showflow.sidebar.collapsed", "false");
  vi.mocked(useFeature).mockReturnValue(false);
  vi.mocked(useEntitlements).mockReturnValue({ features: new Set<FeatureKey>(), isLoading: false });
});

// Heavy sibling subtrees this behavior doesn't touch, each already covered by its own
// test suite (OrgSwitcher.test.tsx, EditorToolbar.test.tsx): stubbed to no-ops so this
// test exercises only the notification-bell wiring, not their internals.
vi.mock("@/components/layout/OrgSwitcher", () => ({ OrgSwitcher: () => null }));
vi.mock("@/features/editor/EditorToolbar", () => ({
  EditorToolbar: () => null,
  EditorModeToggle: () => null,
  EditorPageBadge: () => null,
}));
vi.mock("@/components/layout/ThemeToggle", () => ({ ThemeToggle: () => null }));
// DemoBadge, DemoBar, DemoModeToggle, and DemoScriptRail all call useDemo(), which
// requires a real DemoProvider (itself requiring a real AuthContext) — none is mounted
// by this file's standalone AppLayout render (AuthContext is mocked wholesale above).
// Their own behavior is covered by DemoBar.test.tsx / DemoScriptRail.test.tsx.
vi.mock("@/components/demo/DemoBadge", () => ({ DemoBadge: () => null }));
vi.mock("@/components/demo/DemoBar", () => ({ DemoBar: () => null }));
vi.mock("@/components/demo/DemoSpotlight", () => ({ DemoSpotlight: () => null }));
vi.mock("@/components/demo/DemoModeToggle", () => ({ DemoModeToggle: () => null }));
vi.mock("@/components/demo/DemoScriptRail", () => ({ DemoScriptRail: () => null }));

// The prop under test. A trivial stub in place of the real NotificationsList (its own
// deep-link/read/onNavigate contract is covered by NotificationsList.test.tsx) exposes
// exactly the callback AppLayout wires to it.
vi.mock("@/components/layout/NotificationsList", () => ({
  NotificationsList: ({ onNavigate }: { onNavigate?: () => void }) => (
    <button onClick={() => onNavigate?.()}>notification stub</button>
  ),
}));

interface NavLinkStubProps {
  to: string;
  className?: string | ((opts: { isActive: boolean }) => string);
  onClick?: () => void;
  children: ReactNode;
}
let mockPathname = "/today";
interface LinkStubProps {
  to: string;
  className?: string;
  children: ReactNode;
}
vi.mock("react-router-dom", async (orig) => ({
  ...(await orig<typeof import("react-router-dom")>()),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: mockPathname }),
  NavLink: ({ to, className, children }: NavLinkStubProps) => (
    <a href={to} className={typeof className === "function" ? className({ isActive: false }) : className}>
      {children}
    </a>
  ),
  Link: ({ to, className, children }: LinkStubProps) => (
    <a href={to} className={className}>{children}</a>
  ),
}));

import AppLayout, { LANG_PACK_CACHE_KEY } from "./AppLayout";
import { usePageBreadcrumb } from "./pageBreadcrumb";
import { DEMO_OPEN_NOTIFICATIONS_EVENT } from "@/lib/demo/events";

function mockAuth(isDemo = false) {
  vi.mocked(useAuth).mockReturnValue(
    partialMock<ReturnType<typeof useAuth>>({
      user: partialMock<User>({ id: "u1", email: "admin@example.com" }),
      roles: ["admin"],
      hasRole: () => true,
      viewAsRole: null,
      viewAsUser: null,
      isSuperAdmin: false,
      currentOrg: { id: "o1", name: "Acme Shows", slug: "acme", status: "active", is_demo: isDemo, org_kind: "production", org_kind_set_at: null },
      orgs: [],
      switchOrg: vi.fn(),
      signOut: vi.fn(),
    }),
  );
}

describe("AppLayout notification bell", () => {
  it("closes the notifications popover when NotificationsList reports a navigation", () => {
    mockAuth();
    renderWithProviders(<AppLayout>page content</AppLayout>);

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("notification stub")).toBeInTheDocument();

    fireEvent.click(screen.getByText("notification stub"));

    expect(screen.queryByText("notification stub")).not.toBeInTheDocument();
  });
});

describe("AppLayout demo bell", () => {
  it("bell opens on the demo event in a demo org and ignores it otherwise", () => {
    mockAuth(true);
    const { unmount } = renderWithProviders(<AppLayout>page content</AppLayout>);
    expect(screen.queryByText("notification stub")).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_OPEN_NOTIFICATIONS_EVENT));
    });
    expect(screen.getByText("notification stub")).toBeInTheDocument();
    unmount();

    mockAuth(false);
    renderWithProviders(<AppLayout>page content</AppLayout>);
    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_OPEN_NOTIFICATIONS_EVENT));
    });
    expect(screen.queryByText("notification stub")).not.toBeInTheDocument();
  });
});

describe("AppLayout demo bell focus", () => {
  it("a demo event on an already open bell does not skip the next click-open's focus", () => {
    mockAuth(true);
    renderWithProviders(<AppLayout>page content</AppLayout>);

    // Open by click: Radix moves focus into the popover.
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("notification stub")).toHaveFocus();

    // The demo event lands while the bell is already open: nothing consumes a flag here.
    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_OPEN_NOTIFICATIONS_EVENT));
    });

    // Close through NotificationsList's onNavigate (not Radix's onOpenChange).
    fireEvent.click(screen.getByText("notification stub"));
    expect(screen.queryByText("notification stub")).not.toBeInTheDocument();

    // The next click-open still focuses as usual.
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("notification stub")).toHaveFocus();
  });

  it("a demo-opened bell does not grab focus", () => {
    mockAuth(true);
    renderWithProviders(<AppLayout>page content</AppLayout>);
    act(() => {
      window.dispatchEvent(new CustomEvent(DEMO_OPEN_NOTIFICATIONS_EVENT));
    });
    expect(screen.getByText("notification stub")).not.toHaveFocus();
  });
});

describe("AppLayout account menu language", () => {
  beforeEach(() => mockEntitlements(true));

  it("switches the app language when Deutsch is picked", async () => {
    mockAuth();
    await i18n.changeLanguage("en");
    renderWithProviders(<AppLayout>page content</AppLayout>);

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
    fireEvent.click(screen.getByText("Deutsch"));

    expect(i18n.language).toBe("de");
    await i18n.changeLanguage("en");
  });
});

describe("AppLayout language picker gating (language_packages entitlement)", () => {
  it("hides the language picker when language_packages is off", () => {
    mockAuth();
    mockEntitlements(false);
    renderWithProviders(<AppLayout>page content</AppLayout>);

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));

    expect(screen.queryByText("Deutsch")).not.toBeInTheDocument();
  });

  it("shows the language picker when language_packages is on", async () => {
    mockAuth();
    mockEntitlements(true);
    renderWithProviders(<AppLayout>page content</AppLayout>);

    fireEvent.click(screen.getByRole("button", { name: "Account menu" }));

    expect(await screen.findByText("Deutsch")).toBeInTheDocument();
  });
});

describe("AppLayout force-English gate (language_packages entitlement)", () => {
  // These tests drive the gate via a RErender (flipping the mocked useFeature() return
  // value and calling `rerender`) rather than mounting fresh with the target state already
  // in place. That's deliberate, not incidental: renderWithProviders also mounts a real
  // LanguageProvider, which runs its OWN mount effect syncing i18n to whatever language is
  // already in localStorage. In production that provider mounts (and settles) long before
  // ProtectedRoute ever reaches AppLayout, so there's no contest by the time this effect's
  // guard matters. But mounting both fresh in the same test commit races the two effects
  // against each other (their order is a React implementation detail, not a contract this
  // test should pin), which isn't the behavior under test here — the behavior under test
  // is "when languagePacksEnabled changes, this effect does X", independent of whichever
  // provider mounted first. A rerender only re-fires effects whose dependencies changed, so
  // toggling languagePacksEnabled exercises exactly this effect without also retriggering
  // LanguageProvider's mount-only effect.
  afterEach(async () => {
    // Don't leak the language state this describe block deliberately mutates into
    // sibling tests in this file (or other files sharing the singleton i18n instance).
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LANG_PACK_CACHE_KEY);
    await i18n.changeLanguage("en");
  });

  it("forces the runtime to English when language_packages flips OFF, without clearing the stored preference", async () => {
    mockAuth();
    mockEntitlements(true);
    const { rerender } = renderWithProviders(<AppLayout>page content</AppLayout>);
    await waitFor(() => expect(i18n.language).toBe("en"));

    // Simulate an already-active German session (as if the user picked it earlier,
    // while the module was still entitled).
    localStorage.setItem(STORAGE_KEY, "de");
    await act(async () => { await i18n.changeLanguage("de"); });

    // The org's language_packages entitlement is revoked mid-session.
    mockEntitlements(false);
    await act(async () => { rerender(<AppLayout>page content</AppLayout>); });

    // Display-only: the runtime language flips back to English...
    await waitFor(() => expect(i18n.language).toBe("en"));
    // ...but the user's stored preference is untouched, so a later re-enable restores
    // it rather than defaulting back to English.
    expect(localStorage.getItem(STORAGE_KEY)).toBe("de");
  });

  // The runtime language is only half the story: page minis, the help center and the
  // demo rail render from LanguageContext's `lang`, not from t(). If `lang` did not
  // follow the force, revoking the entitlement would leave those surfaces in German
  // beside English t() copy (and re-granting it would leave them English). Assert the
  // consumer-visible value, not just i18n.language.
  it("flips what LanguageContext reports to consumers when language_packages flips OFF and back ON", async () => {
    mockAuth();
    mockEntitlements(true);
    function LangProbe() {
      return <span data-testid="lang-probe">{useLanguage().lang}</span>;
    }
    const { rerender } = renderWithProviders(<AppLayout><LangProbe /></AppLayout>);

    localStorage.setItem(STORAGE_KEY, "de");
    await act(async () => { await i18n.changeLanguage("de"); });
    expect(screen.getByTestId("lang-probe")).toHaveTextContent("de");

    // Entitlement revoked mid-session: every `lang`-driven surface goes English too.
    mockEntitlements(false);
    await act(async () => { rerender(<AppLayout><LangProbe /></AppLayout>); });
    await waitFor(() => expect(screen.getByTestId("lang-probe")).toHaveTextContent("en"));

    // Granted again: the stored preference comes back on those surfaces, not just in t().
    mockEntitlements(true);
    await act(async () => { rerender(<AppLayout><LangProbe /></AppLayout>); });
    await waitFor(() => expect(screen.getByTestId("lang-probe")).toHaveTextContent("de"));
  });

  it("restores the stored language when language_packages flips back ON", async () => {
    mockAuth();
    mockEntitlements(false);
    const { rerender } = renderWithProviders(<AppLayout>page content</AppLayout>);
    await waitFor(() => expect(i18n.language).toBe("en"));

    // A German preference is already stored (e.g. from a previous entitled session),
    // and the org's language_packages entitlement is granted mid-session.
    localStorage.setItem(STORAGE_KEY, "de");
    mockEntitlements(true);
    await act(async () => { rerender(<AppLayout>page content</AppLayout>); });

    await waitFor(() => expect(i18n.language).toBe("de"));
  });

  it("during the entitlements-loading window, trusts a cached entitlement instead of flashing English", async () => {
    mockAuth();
    // A returning entitled German user: stored 'de', last-known decision cached as entitled.
    localStorage.setItem(STORAGE_KEY, "de");
    localStorage.setItem(LANG_PACK_CACHE_KEY, "1");
    await act(async () => { await i18n.changeLanguage("de"); });

    // Entitlements still loading, so useFeature reports the registry default (false).
    vi.mocked(useEntitlements).mockReturnValue({ features: new Set<FeatureKey>(), isLoading: true });
    vi.mocked(useFeature).mockReturnValue(false);
    renderWithProviders(<AppLayout>page content</AppLayout>);

    // Cache says entitled, so the guard does NOT force English during load: no flash.
    // (The absent-cache path forces English, but on a fresh mount it races LanguageProvider's
    // own effect — see this block's header comment — so it is covered via rerender above,
    // not a fresh mount here.)
    expect(i18n.language).toBe("de");
  });
});

describe("AppLayout breadcrumb", () => {
  function DeepPage() {
    usePageBreadcrumb("/dates", "BOL · Wed, 30/12/2026");
    return <>run of show</>;
  }

  afterEach(() => {
    mockPathname = "/today";
  });

  it("shows Home > parent > the page a deep page names, with the parent linked", () => {
    mockPathname = "/run-of-show/sd-1";
    mockAuth();
    renderWithProviders(<AppLayout><DeepPage /></AppLayout>);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(nav.textContent).toBe("HomeDatesBOL · Wed, 30/12/2026");
    expect(within(nav).getByRole("link", { name: "Dates" })).toHaveAttribute("href", "/dates");
    expect(within(nav).getByText("BOL · Wed, 30/12/2026")).toHaveAttribute("aria-current", "page");
  });
});

describe("AppLayout phone drawer", () => {
  it("renders the full, labelled sidebar even when the rail is collapsed", () => {
    window.localStorage.setItem("showflow.sidebar.collapsed", "true");
    mockAuth();
    renderWithProviders(<AppLayout>page content</AppLayout>);
    const before = screen.queryAllByRole("button", { name: "Account menu" }).length;
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.queryAllByRole("button", { name: "Account menu" })).toHaveLength(before + 1);
  });
});

describe("AppLayout sidebar toggle", () => {
  const aside = () => document.querySelector("aside")!;

  it("collapses and expands the sidebar from the top bar button", () => {
    mockAuth();
    renderWithProviders(<AppLayout>page content</AppLayout>);
    expect(aside()).toHaveClass("w-[220px]");
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(aside()).toHaveClass("w-[68px]");
    expect(window.localStorage.getItem("showflow.sidebar.collapsed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(aside()).toHaveClass("w-[220px]");
  });

  it("puts the toggle in the header, not at the bottom of the sidebar", () => {
    mockAuth();
    renderWithProviders(<AppLayout>page content</AppLayout>);
    const header = document.querySelector("header")!;
    expect(within(header).getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    expect(within(aside()).queryByRole("button", { name: /sidebar/i })).not.toBeInTheDocument();
  });

  it("toggles on [ and ignores [ typed into a field", () => {
    mockAuth();
    renderWithProviders(
      <AppLayout>
        <input aria-label="search" />
      </AppLayout>,
    );
    fireEvent.keyDown(document.body, { key: "[" });
    expect(aside()).toHaveClass("w-[68px]");
    fireEvent.keyDown(screen.getByLabelText("search"), { key: "[" });
    expect(aside()).toHaveClass("w-[68px]");
    fireEvent.keyDown(document.body, { key: "[" });
    expect(aside()).toHaveClass("w-[220px]");
  });
});
