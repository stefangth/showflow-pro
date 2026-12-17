import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { requiredFeatureForPath, runOfShowPath, runOfShowSharePath, runOfShowTimerPath } from "@/config/app.config";

/**
 * Renders the REAL route table of App.tsx (ruling F10: no route helper) with the run of show
 * pages, the providers, the auth gate and the app shell stubbed, so the test breaks when the
 * routes in App.tsx are reordered or rewired, not only a private copy of them.
 *
 * Why the order matters: `/run-of-show/share/:token` and `/run-of-show/:showDateId/timer` rank
 * the same for `/run-of-show/share/timer` (one static and one dynamic segment after the shared
 * prefix), and React Router then takes the route defined first.
 */

const { passthrough } = vi.hoisted(() => ({
  passthrough: ({ children }: { children?: ReactNode }) => children ?? null,
}));

vi.mock("@/features/auth/AuthContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/AuthContext")>()),
  AuthProvider: passthrough,
}));
vi.mock("@/features/editor/EditorContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/editor/EditorContext")>()),
  EditorProvider: passthrough,
}));
vi.mock("@/features/demo/DemoContext", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/demo/DemoContext")>()),
  DemoProvider: passthrough,
}));
vi.mock("@/features/analytics/AnalyticsBridge", () => ({ AnalyticsBridge: () => null }));
vi.mock("@/features/analytics/AnalyticsIdentityBridge", () => ({ AnalyticsIdentityBridge: () => null }));
vi.mock("@/components/consent/CookieConsentBanner", () => ({ CookieConsentBanner: () => null }));
vi.mock("@/features/sample/SampleRefusalGuard", () => ({ SampleRefusalGuard: () => null }));
// The auth gate (which also runs the route's entitlement check) and the app shell are markers.
vi.mock("@/features/auth/ProtectedRoute", () => ({
  ProtectedRoute: ({ children }: { children?: ReactNode }) => <div data-testid="protected">{children}</div>,
  PlatformRoute: ({ children }: { children?: ReactNode }) => <div data-testid="protected">{children}</div>,
}));
vi.mock("@/components/layout/AppLayout", () => ({
  default: ({ children }: { children?: ReactNode }) => <div data-testid="app-layout">{children}</div>,
}));
vi.mock("./pages/RunOfShowPage", () => ({ default: () => <div>editor-page</div> }));
vi.mock("./pages/RunOfShowTimerPage", () => ({ default: () => <div>timer-page</div> }));
vi.mock("./pages/RunOfShowSharePage", () => ({ default: () => <div>share-page</div> }));
vi.mock("./pages/NotFound", () => ({ default: () => <div>not-found-page</div> }));

import App from "./App";

const TOKEN = "a".repeat(64);
const SHOW_DATE_ID = "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f";

function visit(path: string) {
  window.history.pushState({}, "", path);
  render(<App />);
}

const PAGES = ["editor-page", "timer-page", "share-page"];
const shown = () => PAGES.filter((p) => screen.queryByText(p));

describe("run of show routes in App.tsx", () => {
  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("a share link renders the public share page, outside the auth gate and the app shell", () => {
    visit(runOfShowSharePath(TOKEN));
    expect(shown()).toEqual(["share-page"]);
    expect(screen.queryByTestId("protected")).not.toBeInTheDocument();
    expect(screen.queryByTestId("app-layout")).not.toBeInTheDocument();
  });

  it("/run-of-show/share/timer is the share page (a bad token), never the timer, and is not gated", () => {
    visit("/run-of-show/share/timer");
    expect(shown()).toEqual(["share-page"]);
    // The timer pattern also matches this path in requiredFeatureForPath, so the only thing
    // keeping it ungated is that the share route renders outside ProtectedRoute.
    expect(requiredFeatureForPath("/run-of-show/share/timer")).toBe("run_of_show");
    expect(screen.queryByTestId("protected")).not.toBeInTheDocument();
  });

  it("the timer renders inside the auth gate, without the app shell", () => {
    visit(runOfShowTimerPath(SHOW_DATE_ID));
    expect(shown()).toEqual(["timer-page"]);
    expect(screen.getByTestId("protected")).toHaveTextContent("timer-page");
    expect(screen.queryByTestId("app-layout")).not.toBeInTheDocument();
  });

  it("the editor renders inside the auth gate and the app shell", () => {
    visit(runOfShowPath(SHOW_DATE_ID));
    expect(shown()).toEqual(["editor-page"]);
    expect(screen.getByTestId("app-layout")).toHaveTextContent("editor-page");
  });

  it("a deeper path renders none of them", () => {
    visit(`${runOfShowTimerPath(SHOW_DATE_ID)}/extra`);
    expect(shown()).toEqual([]);
    expect(screen.getByText("not-found-page")).toBeInTheDocument();
  });
});
