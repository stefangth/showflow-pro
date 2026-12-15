import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { ROUTES } from "@/config/app.config";
import { useRunOfShowBackLink } from "./useRunOfShowBackLink";

vi.mock("@/features/auth/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: vi.fn() }));

import { useAuth } from "@/features/auth/AuthContext";
import { useFeature } from "@/hooks/useEntitlements";

function run(role: "admin" | "producer" | "artist", bookingFlow = true) {
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role } as never);
  vi.mocked(useFeature).mockReturnValue(bookingFlow);
  return renderHook(() => useRunOfShowBackLink()).result.current;
}

describe("useRunOfShowBackLink", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends admins and the Production Team back to the dates list", () => {
    expect(run("admin")).toEqual({ to: ROUTES.BOOKINGS, labelKey: "editor.back" });
    expect(run("producer")).toEqual({ to: ROUTES.BOOKINGS, labelKey: "editor.back" });
  });

  it("sends an artist to Availability, never to the staff dates list", () => {
    expect(run("artist")).toEqual({ to: ROUTES.AVAILABILITY, labelKey: "editor.backArtist" });
  });

  it("sends an artist to Today when the booking flow is off", () => {
    expect(run("artist", false)).toEqual({ to: ROUTES.DASHBOARD, labelKey: "editor.backHome" });
  });
});
