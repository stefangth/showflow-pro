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

  it("a version bump that leaves data alone (currency, status) is picked up, not stuck behind the last own save", async () => {
    const V2 = "2026-01-10T09:00:00.000002+00:00";
    const { result, rerender } = renderHook(
      ({ order }) => useInlineOrderEdit(order, true),
      { wrapper, initialProps: { order: ORDER } },
    );
    // Own save writes v2. As in the real mutation, its refetch lands (new data at v2)
    // BEFORE mutateAsync resolves, so the hook records v2 after the data change.
    let written: unknown;
    let resolveSave: (v: { updatedAt: string }) => void = () => {};
    mutateAsync.mockReset();
    mutateAsync.mockImplementationOnce((vars: { patch: { data: unknown } }) => {
      written = vars.patch.data;
      return new Promise((r) => { resolveSave = r; });
    }).mockResolvedValue({ updatedAt: "x" });
    let saving: Promise<unknown> = Promise.resolve();
    await act(async () => { saving = result.current.save("venue", "Theater am Park"); });
    act(() => rerender({ order: { ...ORDER, data: written as typeof ORDER.data, updated_at: V2 } }));
    await act(async () => { resolveSave({ updatedAt: V2 }); await saving; });
    // Someone else changes only fee_currency: same data, newer version.
    rerender({ order: { ...ORDER, data: written as typeof ORDER.data, fee_currency: "USD", updated_at: "2026-01-10T09:00:00.000003+00:00" } });

    await act(async () => { await result.current.save("date", "2027-05-24"); });
    expect(mutateAsync.mock.calls[1][0].expectedUpdatedAt).toBe("2026-01-10T09:00:00.000003+00:00");
  });

  it("an older refetch arriving after an own save does not drop the version that save wrote", async () => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValueOnce({ updatedAt: "2026-01-10T09:00:00.000005+00:00" }).mockResolvedValue({ updatedAt: "x" });
    const v1 = { ...ORDER, updated_at: "2026-01-10T09:00:00.000004+00:00" };
    const { result, rerender } = renderHook(
      ({ order }) => useInlineOrderEdit(order, true),
      { wrapper, initialProps: { order: v1 } },
    );
    await act(async () => { await result.current.save("venue", "Theater am Park"); });
    // A refetch that started before the save lands late, with new data at the old version.
    rerender({ order: { ...v1, data: { ...v1.data } } });
    await act(async () => { await result.current.save("date", "2027-05-24"); });
    expect(mutateAsync.mock.calls[1][0].expectedUpdatedAt).toBe("2026-01-10T09:00:00.000005+00:00");
    expect(mutateAsync.mock.calls[1][0].patch.data.venue).toEqual({ value: "Theater am Park", source: "manual" });
  });

  it("a version it cannot read clears the remembered own write instead of keeping it forever", async () => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValueOnce({ updatedAt: "not a timestamp" }).mockResolvedValue({ updatedAt: "x" });
    const { result, rerender } = renderHook(
      ({ order }) => useInlineOrderEdit(order, true),
      { wrapper, initialProps: { order: ORDER } },
    );
    await act(async () => { await result.current.save("venue", "Theater am Park"); });
    rerender({ order: { ...ORDER, updated_at: "2026-01-10T09:00:00.000009+00:00" } });
    await act(async () => { await result.current.save("date", "2027-05-24"); });
    expect(mutateAsync.mock.calls[1][0].expectedUpdatedAt).toBe("2026-01-10T09:00:00.000009+00:00");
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
