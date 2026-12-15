import { describe, it, expect, vi } from "vitest";
import { act } from "@testing-library/react";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createTestQueryClient } from "@/test/queryClient";
import { asSupabase } from "@/test/castHelpers";
import { useRunOfShowRealtime } from "./useRunOfShowRealtime";

interface Sub {
  name: string;
  config: { table: string; filter?: string };
  fire: () => void;
}

function makeClient() {
  const subs: Sub[] = [];
  const removed: unknown[] = [];
  const client = {
    channel(name: string) {
      const chan = {
        name,
        on(_type: string, config: Sub["config"], cb: () => void) {
          subs.push({ name, config, fire: cb });
          return chan;
        },
        subscribe() {
          return chan;
        },
      };
      return chan;
    },
    removeChannel(ch: unknown) {
      removed.push(ch);
      return Promise.resolve("ok" as const);
    },
  };
  return { client, subs, removed };
}

describe("useRunOfShowRealtime", () => {
  it("opens no channel while disabled or without a sheet", () => {
    const { client, subs } = makeClient();
    renderHookWithProviders(() => useRunOfShowRealtime("s1", false, asSupabase(client)));
    renderHookWithProviders(() => useRunOfShowRealtime(null, true, asSupabase(client)));
    expect(subs).toHaveLength(0);
  });

  it("subscribes scoped to the sheet, invalidates on events, and cleans up", () => {
    vi.useFakeTimers();
    try {
      const { client, subs, removed } = makeClient();
      const queryClient = createTestQueryClient();
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const { unmount } = renderHookWithProviders(
        () => useRunOfShowRealtime("s1", true, asSupabase(client)),
        { queryClient },
      );
      // Only the sheet's own row: row and artist-link changes bump it through trg_touch_sheet,
      // and unfiltered DELETE listeners would receive other organisations' row ids.
      expect(subs.map((s) => s.config)).toEqual([
        { event: "*", schema: "public", table: "run_of_show_sheets", filter: "id=eq.s1" },
      ]);
      act(() => {
        subs[0].fire();
        vi.advanceTimersByTime(300);
      });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
      unmount();
      expect(removed).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("also refreshes the extra key prefixes a caller passes", () => {
    vi.useFakeTimers();
    try {
      const { client, subs } = makeClient();
      const queryClient = createTestQueryClient();
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const extra = [["bookings", "run-of-show-mine"]] as const;
      renderHookWithProviders(() => useRunOfShowRealtime("s1", true, asSupabase(client), extra), { queryClient });
      act(() => {
        subs[0].fire();
        vi.advanceTimersByTime(300);
      });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["bookings", "run-of-show-mine"] });
    } finally {
      vi.useRealTimers();
    }
  });
});
