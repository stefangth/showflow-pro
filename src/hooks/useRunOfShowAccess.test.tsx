import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRunOfShowAccess } from "./useRunOfShowAccess";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useCapabilities", () => ({ useCan: vi.fn(), useResolvedCapabilities: vi.fn() }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: vi.fn(), useEntitlements: vi.fn() }));
vi.mock("@/hooks/useRunOfShowSettings", () => ({ useRunOfShowSettings: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useCan, useResolvedCapabilities } from "@/hooks/useCapabilities";
import { useFeature, useEntitlements } from "@/hooks/useEntitlements";
import { useRunOfShowSettings } from "@/hooks/useRunOfShowSettings";

function setup(opts: {
  role: "admin" | "producer" | "artist";
  feature: boolean;
  canEditRight?: boolean;
  loading?: boolean;
  capabilitiesLoading?: boolean;
  artistAccess?: boolean;
  settingsLoading?: boolean;
}) {
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === opts.role } as never);
  vi.mocked(useFeature).mockReturnValue(opts.feature);
  vi.mocked(useEntitlements).mockReturnValue({ features: new Set(), isLoading: !!opts.loading } as never);
  vi.mocked(useCan).mockReturnValue(opts.canEditRight ?? true);
  vi.mocked(useResolvedCapabilities).mockReturnValue({ resolved: new Map(), isLoading: !!opts.capabilitiesLoading });
  vi.mocked(useRunOfShowSettings).mockReturnValue({
    settings: { columns: null, defaults: { itemSeconds: 300, shareExpiry: "day_after" }, shareLinks: true, artistAccess: opts.artistAccess ?? true },
    isLoading: !!opts.settingsLoading,
  } as never);
}
const run = (status: string | null) => renderHook(() => useRunOfShowAccess(status)).result.current;

describe("useRunOfShowAccess", () => {
  beforeEach(() => vi.resetAllMocks());

  it("feature off: nobody can view or edit", () => {
    for (const role of ["admin", "producer", "artist"] as const) {
      setup({ role, feature: false });
      expect(run("confirmed")).toMatchObject({ canView: false, canEdit: false });
    }
  });
  it("artist: suggested cannot view, soft_booked and confirmed can view but not edit", () => {
    setup({ role: "artist", feature: true });
    expect(run("suggested").canView).toBe(false);
    expect(run(null).canView).toBe(false);
    expect(run("cancelled").canView).toBe(false);
    expect(run("soft_booked")).toMatchObject({ canView: true, canEdit: false });
    expect(run("confirmed")).toMatchObject({ canView: true, canEdit: false });
  });
  it("producer without the right can view but not edit", () => {
    setup({ role: "producer", feature: true, canEditRight: false });
    expect(run(null)).toMatchObject({ canView: true, canEdit: false });
  });
  it("producer with the right and admin can edit", () => {
    setup({ role: "producer", feature: true, canEditRight: true });
    expect(run(null)).toMatchObject({ canView: true, canEdit: true });
    setup({ role: "admin", feature: true });
    expect(run(null)).toMatchObject({ canView: true, canEdit: true });
  });
  it("reports pending while entitlements load", () => {
    setup({ role: "admin", feature: true, loading: true });
    expect(run(null).pending).toBe(true);
  });
  it("a producer is pending while capabilities load, even though useCan answers the default", () => {
    // useCan falls back to the registry default (true) while loading.
    setup({ role: "producer", feature: true, canEditRight: true, capabilitiesLoading: true });
    expect(run(null).pending).toBe(true);
    setup({ role: "producer", feature: true, canEditRight: false, capabilitiesLoading: false });
    expect(run(null)).toMatchObject({ pending: false, canEdit: false });
  });
  it("admins and artists do not wait for capabilities", () => {
    setup({ role: "admin", feature: true, capabilitiesLoading: true });
    expect(run(null).pending).toBe(false);
    setup({ role: "artist", feature: true, capabilitiesLoading: true });
    expect(run("confirmed").pending).toBe(false);
  });
  it("artist access off: a booked artist cannot view, staff still can", () => {
    setup({ role: "artist", feature: true, artistAccess: false });
    expect(run("confirmed")).toMatchObject({ canView: false, canEdit: false });
    setup({ role: "producer", feature: true, artistAccess: false });
    expect(run(null).canView).toBe(true);
    setup({ role: "admin", feature: true, artistAccess: false });
    expect(run(null)).toMatchObject({ canView: true, canEdit: true });
  });
  it("a booked artist is pending while the settings load", () => {
    setup({ role: "artist", feature: true, settingsLoading: true });
    expect(run("confirmed").pending).toBe(true);
    setup({ role: "admin", feature: true, settingsLoading: true });
    expect(run(null).pending).toBe(false);
  });
});
