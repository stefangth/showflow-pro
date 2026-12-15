import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRunOfShowAccess } from "./useRunOfShowAccess";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useCapabilities", () => ({ useCan: vi.fn() }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: vi.fn(), useEntitlements: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useCan } from "@/hooks/useCapabilities";
import { useFeature, useEntitlements } from "@/hooks/useEntitlements";

function setup(opts: { role: "admin" | "producer" | "artist"; feature: boolean; canEditRight?: boolean; loading?: boolean }) {
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === opts.role } as never);
  vi.mocked(useFeature).mockReturnValue(opts.feature);
  vi.mocked(useEntitlements).mockReturnValue({ features: new Set(), isLoading: !!opts.loading } as never);
  vi.mocked(useCan).mockReturnValue(opts.canEditRight ?? true);
}
const run = (status: string | null) => renderHook(() => useRunOfShowAccess({ id: "sd-1" }, status)).result.current;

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
});
