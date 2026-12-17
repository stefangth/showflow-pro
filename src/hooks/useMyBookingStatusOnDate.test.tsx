import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

// Populate the hoisted holder with the approved fake after imports run (see useCities.test.tsx).
const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: vi.fn(),
  useEffectiveUserId: () => "user-1",
}));

Object.assign(
  client,
  createFakeSupabase({
    artists: { data: { id: "a1", org_id: "org-1", user_id: "user-1" }, error: null },
    bookings: { data: [{ status: "confirmed" }], error: null },
  }),
);

import { useAuth } from "@/features/auth/AuthContext";
import { useMyBookingStatusOnDate } from "./useMyBookingStatusOnDate";

function setRole(role: "admin" | "artist") {
  vi.mocked(useAuth).mockReturnValue({ hasRole: (r: string) => r === role, currentOrg: { id: "org-1" } } as never);
}

describe("useMyBookingStatusOnDate", () => {
  beforeEach(() => {
    (client.calls as unknown[]).length = 0;
  });

  it("is loading until the artist link and the status have both arrived", async () => {
    setRole("artist");
    const { result } = renderHookWithProviders(() => useMyBookingStatusOnDate("sd-1"));
    expect(result.current).toEqual({ status: null, isLoading: true, artistId: null });
    await waitFor(() => expect(result.current).toEqual({ status: "confirmed", isLoading: false, artistId: "a1" }));
  });

  it("is never loading for staff and fetches nothing", async () => {
    setRole("admin");
    const { result } = renderHookWithProviders(() => useMyBookingStatusOnDate("sd-1"));
    expect(result.current).toEqual({ status: null, isLoading: false, artistId: null });
    expect(client.calls as unknown[]).toHaveLength(0);
  });
});
