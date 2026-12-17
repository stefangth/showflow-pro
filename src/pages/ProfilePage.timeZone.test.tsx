import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

// Same harness as ProfilePage.identity.test.tsx: real useMyProfile over the fake client.
vi.mock("@/features/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@x.com" }, hasRole: () => true }) }));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/hooks/useMyArtist", () => ({ useMyArtist: () => ({ data: null }) }));
vi.mock("@/hooks/useMyBlockedDatesCount", () => ({ useMyBlockedDatesCount: () => ({ data: 0 }) }));

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
Object.assign(
  client,
  createFakeSupabase({
    profiles: { data: { user_id: "u1", display_name: "Ada", phone: "", time_zone: "Europe/London", detected_time_zone: null }, error: null },
    notification_preferences: { data: null, error: null },
  }),
);

import ProfilePage from "./ProfilePage";

type Call = { table: string; method: string; args: unknown[] };
const calls = () => (client.calls ?? []) as Call[];

describe("ProfilePage time zone", () => {
  it("shows the saved zone", async () => {
    renderWithProviders(<ProfilePage />);
    await waitFor(() => expect(screen.getByLabelText(/^time zone$/i)).toHaveTextContent("London"));
  });

  it("saves a fixed zone, and null for Automatic", async () => {
    renderWithProviders(<ProfilePage />);
    const trigger = await screen.findByLabelText(/^time zone$/i);
    await waitFor(() => expect(trigger).toHaveTextContent("London"));

    fireEvent.click(trigger);
    fireEvent.change(await screen.findByPlaceholderText(/search/i), { target: { value: "New York" } });
    fireEvent.click(await screen.findByText("New York"));
    await waitFor(() => expect(calls()).toContainEqual({ table: "profiles", method: "update", args: [{ time_zone: "America/New_York" }] }));

    await waitFor(() => expect(trigger).not.toBeDisabled());
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByText(/^Automatic$/));
    await waitFor(() => expect(calls()).toContainEqual({ table: "profiles", method: "update", args: [{ time_zone: null }] }));
  });
});
