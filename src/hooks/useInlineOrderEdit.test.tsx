import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mutateAsync = vi.fn();
vi.mock("@/hooks/useHireOrders", () => ({
  useUpdateHireOrderDraft: () => ({ mutateAsync, isPending: false }),
}));

import { useInlineOrderEdit } from "./useInlineOrderEdit";

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

const ORDER = {
  id: "o1",
  status: "draft",
  fee_currency: "EUR",
  data: {
    venue: { value: "Halle 3", source: "manual" },
    date: { value: "2027-05-01", source: "manual" },
  },
};

describe("useInlineOrderEdit", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue(undefined);
  });

  it("a second save before the refetch lands keeps the first save's value", async () => {
    // The order prop never changes here: the refetch has not landed yet.
    const { result } = renderHook(() => useInlineOrderEdit(ORDER, true), { wrapper });
    await act(async () => {
      await Promise.all([
        result.current.save("venue", "Theater am Park", "showflow"),
        result.current.save("date", "2027-05-24", "showflow"),
      ]);
    });
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    const second = mutateAsync.mock.calls[1][0].patch.data;
    expect(second.venue).toEqual({ value: "Theater am Park", source: "showflow" });
    expect(second.date).toEqual({ value: "2027-05-24", source: "showflow" });
  });

  it("saving an unchanged value writes nothing and closes the field", async () => {
    const { result } = renderHook(() => useInlineOrderEdit(ORDER, true), { wrapper });
    act(() => result.current.setEditingKey("venue"));
    await act(async () => { await result.current.save("venue", " Halle 3 "); });
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(result.current.editingKey).toBeNull();
  });

  it("saving one value leaves a different open field open", async () => {
    const { result } = renderHook(() => useInlineOrderEdit(ORDER, true), { wrapper });
    act(() => result.current.setEditingKey("fee"));
    await act(async () => { await result.current.save("venue", "Theater am Park", "showflow"); });
    expect(result.current.editingKey).toBe("fee");
  });
});
