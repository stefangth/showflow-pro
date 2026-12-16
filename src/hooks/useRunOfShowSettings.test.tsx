import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";

const { client } = vi.hoisted(() => ({ client: {} as Record<string, unknown> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ currentOrg: { id: "org-1" }, hasRole: () => true }),
}));

import {
  useLiveRunOfShowShareLinkCount,
  useRevokeAllRunOfShowShareLinks,
  useRunOfShowSettings,
  useSaveRunOfShowSetting,
} from "./useRunOfShowSettings";

function seed(extra: Record<string, unknown> = {}) {
  for (const k of Object.keys(client)) delete client[k];
  Object.assign(
    client,
    createFakeSupabase({
      app_settings: { data: [{ org_id: "org-1", key: "run_of_show_artist_access", value: false }], error: null },
      run_of_show_share_links: { data: null, error: null, count: 2 },
      "rpc:revoke_run_of_show_share_links": { data: 2, error: null },
      ...extra,
    }),
  );
}

describe("useRunOfShowSettings", () => {
  beforeEach(() => seed());

  it("answers the code defaults until the read lands, then the stored values", async () => {
    const { result } = renderHookWithProviders(() => useRunOfShowSettings());
    expect(result.current.settings.artistAccess).toBe(true);
    await waitFor(() => expect(result.current.settings.artistAccess).toBe(false));
    expect(result.current.settings.shareLinks).toBe(true);
  });

  it("keeps the code defaults when the read fails, so a booked artist keeps the UI entry point", async () => {
    // The database is the real gate (artist RLS checks the switch), so the UI falls back open.
    seed({ app_settings: { data: null, error: { message: "boom" } } });
    const { result } = renderHookWithProviders(() => useRunOfShowSettings());
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.settings.artistAccess).toBe(true);
    expect(result.current.settings.shareLinks).toBe(true);
  });

  it("reads nothing when disabled", () => {
    renderHookWithProviders(() => useRunOfShowSettings({ enabled: false }));
    expect(client.calls as unknown[]).toHaveLength(0);
  });
});

describe("run of show settings mutations", () => {
  beforeEach(() => seed());

  it("saves one key as the org row", async () => {
    const { result } = renderHookWithProviders(() => useSaveRunOfShowSetting());
    await act(() => result.current.mutateAsync({ key: "run_of_show_share_links", value: false }));
    expect(client.calls as unknown[]).toContainEqual({
      table: "app_settings",
      method: "upsert",
      args: [{ org_id: "org-1", key: "run_of_show_share_links", value: false }, { onConflict: "org_id,key" }],
    });
  });

  it("counts live links and revokes them all", async () => {
    const count = renderHookWithProviders(() => useLiveRunOfShowShareLinkCount(true));
    await waitFor(() => expect(count.result.current.data).toBe(2));
    const revoke = renderHookWithProviders(() => useRevokeAllRunOfShowShareLinks());
    let revoked = 0;
    await act(async () => {
      revoked = await revoke.result.current.mutateAsync();
    });
    expect(revoked).toBe(2);
  });

  it("does not count while disabled", () => {
    renderHookWithProviders(() => useLiveRunOfShowShareLinkCount(false));
    expect(client.calls as unknown[]).toHaveLength(0);
  });
});
