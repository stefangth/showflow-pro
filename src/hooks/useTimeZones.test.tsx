import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

let orgZone: string | undefined = "Europe/Berlin";
let profile: { time_zone: string | null; detected_time_zone: string | null } | undefined;

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ currentOrg: { id: "org-1", time_zone: orgZone }, user: { id: "u-1" } }),
}));
vi.mock("@/hooks/useMyProfile", () => ({ useMyProfile: () => ({ data: profile }) }));
vi.mock("@/lib/timeZones", async (orig) => ({
  ...(await orig<typeof import("@/lib/timeZones")>()),
  detectedTimeZone: () => "Europe/Berlin",
}));

import { useMyTimeZone, useOrgTimeZone, useZoneForDate } from "./useTimeZones";

beforeEach(() => {
  orgZone = "Europe/Berlin";
  profile = { time_zone: null, detected_time_zone: null };
});

describe("useTimeZones", () => {
  it("defaults the workspace zone to Berlin", () => {
    orgZone = undefined;
    expect(renderHook(() => useOrgTimeZone()).result.current).toBe("Europe/Berlin");
  });

  it("uses the device zone on Automatic and a chosen zone otherwise", () => {
    expect(renderHook(() => useMyTimeZone()).result.current).toBe("Europe/Berlin");
    profile = { time_zone: "America/New_York", detected_time_zone: "Europe/Berlin" };
    expect(renderHook(() => useMyTimeZone()).result.current).toBe("America/New_York");
  });

  it("lets a city zone win and reports a different clock", () => {
    const { result } = renderHook(() => useZoneForDate({ city: { time_zone: "Europe/London" } }));
    expect(result.current).toEqual({ venueZone: "Europe/London", viewerZone: "Europe/Berlin", differs: true });
  });

  it("treats a same-offset zone as no difference", () => {
    orgZone = "Europe/Paris";
    const { result } = renderHook(() => useZoneForDate({ city: null }));
    expect(result.current.differs).toBe(false);
  });
});
