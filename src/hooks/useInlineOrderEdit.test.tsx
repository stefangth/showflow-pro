import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mutateAsync = vi.fn();
vi.mock("@/hooks/useHireOrders", () => ({
  useUpdateHireOrderDraft: () => ({ mutateAsync, isPending: false }),
}));

import { HireOrderConflictError } from "@/data/hireOrders";
import { useInlineOrderEdit } from "./useInlineOrderEdit";

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

const ORDER = {
  id: "o1",
  status: "draft",
  fee_currency: "EUR",
  updated_at: "v1",
  data: {
    venue: { value: "Halle 3", source: "manual" },
    date: { value: "2027-05-01", source: "manual" },
  },
};

describe("useInlineOrderEdit", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValueOnce({ updatedAt: "v2" }).mockResolvedValue({ updatedAt: "v3" });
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
    // Each save expects the version the one before it wrote, not the stale prop.
    expect(mutateAsync.mock.calls[0][0].expectedUpdatedAt).toBe("v1");
    expect(mutateAsync.mock.calls[1][0].expectedUpdatedAt).toBe("v2");
  });

  it("a conflict keeps the field open, and the next save after the refetch expects the new version", async () => {
    mutateAsync.mockReset();
    mutateAsync.mockRejectedValueOnce(new HireOrderConflictError()).mockResolvedValue({ updatedAt: "v9" });
    const { result, rerender } = renderHook(
      ({ order }) => useInlineOrderEdit(order, true),
      { wrapper, initialProps: { order: ORDER } },
    );
    act(() => result.current.setEditingKey("venue"));
    await act(async () => {
      await expect(result.current.save("venue", "Theater am Park")).rejects.toBeInstanceOf(HireOrderConflictError);
    });
    expect(result.current.editingKey).toBe("venue");

    // Reload: the other person's version arrives with a new updated_at and data.
    const fresh = { ...ORDER, updated_at: "v8", data: { ...ORDER.data, date: { value: "2027-06-01", source: "manual" } } };
    rerender({ order: fresh });
    await act(async () => { await result.current.save("venue", "Theater am Park"); });
    const call = mutateAsync.mock.calls[1][0];
    expect(call.expectedUpdatedAt).toBe("v8");
    // Built on their version: their date survives, the typed venue lands on top.
    expect(call.patch.data.date).toEqual({ value: "2027-06-01", source: "manual" });
    expect(call.patch.data.venue).toEqual({ value: "Theater am Park", source: "manual" });
    expect(result.current.editingKey).toBeNull();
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
