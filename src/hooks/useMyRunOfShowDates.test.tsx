import { describe, it, expect, vi, beforeEach } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ hasRole: (r: string) => r === "artist", currentOrg: { id: "org-1" } }),
  useEffectiveUserId: () => "user-1",
}));
const feature = { on: true };
vi.mock("@/hooks/useEntitlements", () => ({ useFeature: () => feature.on }));

Object.assign(
  client,
  createFakeSupabase({
    artists: { data: { id: "a1", org_id: "org-1", user_id: "user-1" }, error: null },
    bookings: {
      data: [{ status: "confirmed", show_date: { id: "d1", date: "2999-01-01", session_1: null, session_2: null, session_3: null, duration_minutes: null, venue: null, show: null } }],
      error: null,
    },
    run_of_show_sheets: { data: [{ id: "s1", show_date_id: "d1", updated_at: "x" }], error: null },
    run_of_show_rows: { data: [{ id: "r1", sheet_id: "s1", position: 0, run_of_show_row_artists: [] }], error: null },
  }),
);

import { useMyRunOfShowDates } from "./useMyRunOfShowDates";

describe("useMyRunOfShowDates", () => {
  beforeEach(() => {
    (client.calls as unknown[]).length = 0;
  });

  it("loads the artist's dates with a run of show while the module is on", async () => {
    feature.on = true;
    const { result } = renderHookWithProviders(() => useMyRunOfShowDates());
    await waitFor(() => expect(result.current.data?.map((d) => d.showDateId)).toEqual(["d1"]));
    expect(result.current.artistId).toBe("a1");
  });

  it("fetches nothing while the module is off", async () => {
    feature.on = false;
    const { result } = renderHookWithProviders(() => useMyRunOfShowDates());
    expect(result.current.enabled).toBe(false);
    expect(result.current.data).toBeUndefined();
    expect(client.calls as unknown[]).toHaveLength(0);
  });

  it("fetches nothing when the caller disables it", async () => {
    feature.on = true;
    renderHookWithProviders(() => useMyRunOfShowDates({ enabled: false }));
    expect(client.calls as unknown[]).toHaveLength(0);
  });
});
