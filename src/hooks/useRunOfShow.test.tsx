import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import i18n from "@/i18n";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { createFakeSupabase } from "@/test/supabaseFake";
import { supabase } from "@/integrations/supabase/client";
import {
  useRunOfShowMutation,
  useCopyRunOfShow,
  useRunOfShowCopySources,
  useRunOfShowSheetDate,
} from "./useRunOfShow";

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

  let rpcSpy: ReturnType<typeof vi.spyOn>;
  const run = async (error: { message: string }) => {
    const fake = createFakeSupabase({ "rpc:copy_run_of_show": { data: null, error: error as unknown as Error } });
    rpcSpy = vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result } = renderHookWithProviders(() => useCopyRunOfShow());
    await act(async () => {
      result.current.mutate({ showDateId: "t", sourceSheetId: "s", replace: true });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  };

  it("does not toast copyNotEmpty, the caller handles it", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_target_not_empty" });
    expect(spy).not.toHaveBeenCalled();
  });

  it("refreshes the run-of-show prefix after copyNotEmpty, but not after other errors", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "");
    const fake = createFakeSupabase({
      "rpc:copy_run_of_show": { data: null, error: { message: "run_of_show_copy_target_not_empty" } as unknown as Error },
    });
    vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result, queryClient } = renderHookWithProviders(() => useCopyRunOfShow());
    const inv = vi.spyOn(queryClient, "invalidateQueries");
    await act(async () => {
      result.current.mutate({ showDateId: "t", sourceSheetId: "s", replace: false });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(inv).toHaveBeenCalledWith({ queryKey: ["run-of-show"] });
  });

  it("toasts every other error through the i18n path", async () => {
    const spy = vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_source_not_found" });
    expect(spy).toHaveBeenCalledWith(i18n.t("runOfShow:errors.copySourceGone"));
  });

  it("calls copy_run_of_show with the target, source and replace flag", async () => {
    vi.spyOn(toast, "error").mockImplementation(() => "");
    await run({ message: "run_of_show_copy_target_not_empty" });
    expect(rpcSpy).toHaveBeenCalledWith("copy_run_of_show", {
      p_show_date: "t",
      p_source_sheet: "s",
      p_replace: true,
    });
  });
});

describe("useRunOfShowCopySources", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stays disabled without a date id", () => {
    const rpc = vi.spyOn(supabase, "rpc");
    const { result } = renderHookWithProviders(() => useRunOfShowCopySources(null));
    expect(result.current.fetchStatus).toBe("idle");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("loads the sources for a date under the run-of-show key", async () => {
    const fake = createFakeSupabase({ "rpc:run_of_show_copy_sources": { data: [], error: null } });
    const rpc = vi.spyOn(supabase, "rpc").mockImplementation(((n: string, a: unknown) =>
      (fake as unknown as { rpc: (n: string, a: unknown) => unknown }).rpc(n, a)) as never);
    const { result, queryClient } = renderHookWithProviders(() => useRunOfShowCopySources("sd-1"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(rpc).toHaveBeenCalledWith("run_of_show_copy_sources", { p_show_date: "sd-1" });
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "copy-sources", "sd-1"]);
  });
});

describe("useRunOfShowSheetDate", () => {
  afterEach(() => vi.restoreAllMocks());

  it("stays disabled without a sheet id", () => {
    const { result } = renderHookWithProviders(() => useRunOfShowSheetDate(null));
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("uses the run-of-show sheet-date key shape", () => {
    const { queryClient } = renderHookWithProviders(() => useRunOfShowSheetDate("sh-1"));
    expect(queryClient.getQueryCache().getAll()[0].queryKey).toEqual(["run-of-show", "sheet-date", "sh-1"]);
  });
});
