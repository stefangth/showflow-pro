import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import i18n from "@/i18n";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { supabase } from "@/integrations/supabase/client";
import { useRunOfShowMutation, useCopyRunOfShow } from "./useRunOfShow";

describe("useRunOfShowMutation errors", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  it("toasts the translated message, not the raw database message", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { result } = renderHookWithProviders(() =>
      useRunOfShowMutation(() => Promise.reject({ message: "run_of_show_row_limit" })),
    );
    await act(async () => {
      result.current.mutate(undefined);
    });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.rowLimit"));
    expect(spy.mock.calls[0][0]).not.toContain("run_of_show_row_limit");
    expect(spy.mock.calls[0][0]).toBe("This sheet is full. Remove a row before adding another.");
  });

  it("falls back to the generic message for an unknown error", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { result } = renderHookWithProviders(() =>
      useRunOfShowMutation(() => Promise.reject(new Error("boom"))),
    );
    await act(async () => {
      result.current.mutate(undefined);
    });
    await waitFor(() => expect(spy).toHaveBeenCalledWith("Something went wrong. Try again."));
  });
});

describe("useCopyRunOfShow", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });
  afterEach(() => vi.restoreAllMocks());

  const run = async (error: { message: string }) => {
    const fake = createFakeSupabase({ "rpc:copy_run_of_show": { data: null, error: error as unknown as Error } });
    vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result } = renderHookWithProviders(() => useCopyRunOfShow());
    await act(async () => {
      result.current.mutate({ showDateId: "t", sourceSheetId: "s", replace: false });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  };

  it("does not toast copyNotEmpty, the caller handles it", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_target_not_empty" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("toasts every other error through the i18n path", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_source_not_found" });
    expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.copySourceGone"));
  });
});
