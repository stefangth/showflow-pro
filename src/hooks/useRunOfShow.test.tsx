import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import i18n from "@/i18n";
import { renderHookWithProviders } from "@/test/renderWithProviders";
import { useRunOfShowMutation } from "./useRunOfShow";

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
