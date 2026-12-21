import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() },
}));
vi.mock("@/hooks/useMyArtist", () => ({ useMyArtist: vi.fn() }));
vi.mock("@/data/hireOrders", async (importOriginal) => ({
  // The real conflict error, so the hook's conflict branch is exercised as shipped.
  HireOrderConflictError: (await importOriginal<typeof import("@/data/hireOrders")>()).HireOrderConflictError,
  isHireOrderConflict: (await importOriginal<typeof import("@/data/hireOrders")>()).isHireOrderConflict,
  fetchHireOrdersForDate: vi.fn(),
  fetchHireOrder: vi.fn(),
  fetchMyHireOrders: vi.fn(),
  fetchHireOrders: vi.fn(),
  invokeHireOrderAction: vi.fn(),
  updateHireOrderStatus: vi.fn(),
  updateHireOrderDraft: vi.fn(),
}));
// useHireOrderTerms is the only useHireOrders.ts consumer of resolveOrgSetting
// exercised in this file (useHireOrderCountersignMode has no unit test here),
// so mocking the whole module is safe.
vi.mock("@/data/settings", () => ({ resolveOrgSetting: vi.fn() }));

import { toast } from "sonner";
import { useMyArtist } from "@/hooks/useMyArtist";
import { resolveOrgSetting } from "@/data/settings";
import { HIRE_ORDER_DEFAULT_TERMS } from "@/config/app.config";
import {
  fetchHireOrdersForDate,
  fetchHireOrder,
  fetchMyHireOrders,
  fetchHireOrders,
  invokeHireOrderAction,
  updateHireOrderStatus,
  updateHireOrderDraft,
  HireOrderConflictError,
} from "@/data/hireOrders";
import {
  useHireOrdersForDate,
  useHireOrder,
  useMyHireOrders,
  useHireOrders,
  useHireOrderAction,
  useMarkCountersigned,
  useVoidHireOrder,
  useUpdateHireOrderDraft,
  useHireOrderTerms,
} from "./useHireOrders";

function wrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { Wrapper, qc };
}

describe("useHireOrdersForDate", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches for a given show date id", async () => {
    vi.mocked(fetchHireOrdersForDate).mockResolvedValue([{ id: "ho-1" }] as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrdersForDate("d1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: "ho-1" }]);
    expect(fetchHireOrdersForDate).toHaveBeenCalledWith(expect.anything(), "d1");
  });

  it("stays disabled without a showDateId", () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrdersForDate(undefined), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchHireOrdersForDate).not.toHaveBeenCalled();
  });
});

describe("useHireOrder", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches a single order by id", async () => {
    vi.mocked(fetchHireOrder).mockResolvedValue({ id: "ho-1" } as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrder("ho-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchHireOrder).toHaveBeenCalledWith(expect.anything(), "ho-1");
  });

  it("stays disabled without an id", () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrder(undefined), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
  });
});

describe("useMyHireOrders", () => {
  beforeEach(() => vi.clearAllMocks());

  it("derives artistIds from useMyArtist and fetches", async () => {
    vi.mocked(useMyArtist).mockReturnValue({ data: { id: "artist-1" } } as never);
    vi.mocked(fetchMyHireOrders).mockResolvedValue([{ id: "ho-1" }] as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useMyHireOrders(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMyHireOrders).toHaveBeenCalledWith(expect.anything(), ["artist-1"]);
  });

  it("stays disabled when there is no linked artist", () => {
    vi.mocked(useMyArtist).mockReturnValue({ data: null } as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useMyHireOrders(), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchMyHireOrders).not.toHaveBeenCalled();
  });
});

describe("useHireOrders", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches for a given org and filters", async () => {
    vi.mocked(fetchHireOrders).mockResolvedValue([{ id: "ho-1" }] as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrders("org-1", { status: ["draft"] }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: "ho-1" }]);
    expect(fetchHireOrders).toHaveBeenCalledWith(expect.anything(), "org-1", { status: ["draft"] });
  });

  it("defaults filters to {} when omitted", async () => {
    vi.mocked(fetchHireOrders).mockResolvedValue([] as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrders("org-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchHireOrders).toHaveBeenCalledWith(expect.anything(), "org-1", {});
  });

  it("stays disabled without an orgId", () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrders(null), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(fetchHireOrders).not.toHaveBeenCalled();
  });
});

describe("useHireOrderTerms", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resolves the org's hire_order_terms setting (with the shared default fallback) and normalizes it", async () => {
    vi.mocked(resolveOrgSetting).mockResolvedValue({
      templates: [{ id: "tpl-a", name: "VIP Contract", clauses: [] }],
      default_id: "tpl-a",
    } as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderTerms("org-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({
      templates: [{ id: "tpl-a", name: "VIP Contract", clauses: [] }],
      default_id: "tpl-a",
    });
    expect(resolveOrgSetting).toHaveBeenCalledWith(
      expect.anything(),
      "org-1",
      "hire_order_terms",
      HIRE_ORDER_DEFAULT_TERMS,
    );
  });

  it("normalizes the legacy lean/standard/full shape into the templates array", async () => {
    vi.mocked(resolveOrgSetting).mockResolvedValue({
      lean: [],
      standard: [{ title: "Payment", body: "Net 30" }],
      full: [],
    } as never);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderTerms("org-1"), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.templates.map((t) => t.id)).toEqual(["lean", "standard", "full"]);
    expect(result.current.data?.default_id).toBe("standard");
  });

  it("stays disabled without an orgId", () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderTerms(null), { wrapper: Wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(resolveOrgSetting).not.toHaveBeenCalled();
  });
});

describe("useHireOrderAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("toasts a success summary when draft creates orders, and invalidates hire-orders", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ created: ["ho-1", "ho-2"], skipped: [] });
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft", org_id: "org-1", show_date_id: "d1" });
    });

    expect(invokeHireOrderAction).toHaveBeenCalledWith(expect.anything(), { action: "draft", org_id: "org-1", show_date_id: "d1" });
    expect(toast.success).toHaveBeenCalledWith("Drafted 2 contracts");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
  });

  it("toasts an error with the skip reason when draft produces only skips", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ created: [], skipped: [{ booking_id: "b1", reason: "exists" }] });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft", org_id: "org-1" });
    });

    expect(toast.error).toHaveBeenCalledWith("No contracts drafted: already ordered");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("toasts success AND a warning when a draft creates some but skips others", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      created: ["ho-1"],
      skipped: [
        { booking_id: "b1", reason: "exists" },
        { booking_id: "b2", reason: "exists" },
      ],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft", org_id: "org-1", show_date_id: "d1" });
    });

    expect(toast.success).toHaveBeenCalledWith("Drafted 1 contract");
    // Deduped, number-agnostic reason copy: two `exists` skips collapse to one phrase
    // that reads correctly after a plural count ("2 bookings skipped: already ordered").
    expect(toast.warning).toHaveBeenCalledWith("2 bookings skipped: already ordered");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts an info message when draft has nothing to do (zero created, zero skipped)", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ created: [], skipped: [] });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft", org_id: "org-1", show_date_id: "d1" });
    });

    expect(toast.info).toHaveBeenCalledWith("No bookings need contracts");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("summarizes draft-batch created, skipped, and failed artist outcomes", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      created: ["ho-1", "ho-2"],
      skipped: [{ artist_id: "a-3", reason: "exists" }],
      errors: [{ artist_id: "a-4", reason: "artist_not_found" }],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        action: "draft-batch",
        org_id: "org-1",
        artists: [],
        manual: {},
      });
    });

    expect(toast.success).toHaveBeenCalledWith("Drafted 2 contracts");
    expect(toast.warning).toHaveBeenCalledWith("1 artist skipped: already ordered");
    expect(toast.error).toHaveBeenCalledWith("1 artist failed: artist not found");
  });

  it("warns how many dates were left out when draft-batch reports date_conflicts (plural)", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      created: ["ho-1"],
      skipped: [],
      errors: [],
      date_conflicts: [
        { artist_id: "a-1", dropped: ["d1", "d2"] },
        { artist_id: "a-2", dropped: ["d3"] },
      ],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft-batch", org_id: "org-1", artists: [], manual: {} });
    });

    expect(toast.success).toHaveBeenCalledWith("Drafted 1 contract");
    expect(toast.warning).toHaveBeenCalledWith("3 dates already had an order and were left out");
  });

  it("uses singular wording when exactly one date is left out", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      created: ["ho-1"],
      skipped: [],
      errors: [],
      date_conflicts: [{ artist_id: "a-1", dropped: ["d1"] }],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "draft-batch", org_id: "org-1", artists: [], manual: {} });
    });

    expect(toast.warning).toHaveBeenCalledWith("1 date already had an order and was left out");
  });

  it("toasts after a successful resend", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ sent_at: "2026-06-01T12:00:00.000Z" });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "resend", org_id: "org-1", order_id: "ho-1" });
    });

    expect(toast.success).toHaveBeenCalledWith("Contract resent");
  });

  it("toasts issued and failed counts separately for issue, with friendly copy for missing_terms", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      issued: ["ho-1"],
      failed: [{ order_id: "ho-2", issues: ["missing_terms"] }],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "issue", org_id: "org-1", order_ids: ["ho-1", "ho-2"] });
    });

    expect(toast.success).toHaveBeenCalledWith("Issued 1 contract");
    expect(toast.error).toHaveBeenCalledWith(
      "1 contract failed to issue: Add terms in Settings before issuing",
    );
  });

  it("maps multiple distinct failure codes to friendly copy, deduped and joined", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      issued: [],
      failed: [
        { order_id: "ho-1", issues: ["missing_fee"] },
        { order_id: "ho-2", issues: ["missing_fee", "missing_recipient_email"] },
        { order_id: "ho-3", issues: ["some_unmapped_code"] },
      ],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "issue", org_id: "org-1", order_ids: ["ho-1", "ho-2", "ho-3"] });
    });

    expect(toast.error).toHaveBeenCalledWith(
      "3 contracts failed to issue: Set an engagement fee before issuing, Add a recipient email before issuing, some_unmapped_code",
    );
  });

  it("surfaces documenso_failed as a warning alongside a successful issue, not the failed-to-issue error", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      issued: ["ho-1"],
      failed: [{ order_id: "ho-1", issues: ["documenso_failed"] }],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "issue", org_id: "org-1", order_ids: ["ho-1"] });
    });

    expect(toast.success).toHaveBeenCalledWith("Issued 1 contract");
    expect(toast.warning).toHaveBeenCalledWith("1 contract issued, but countersign delivery failed");
    // The order counts toward "Issued 1" only -- it must not also read as a
    // failure, which would contradict the success toast right above it.
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("keeps a genuine issue failure separate from a documenso_failed warning when both occur in the same batch", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({
      issued: ["ho-1"],
      failed: [
        { order_id: "ho-1", issues: ["documenso_failed"] },
        { order_id: "ho-2", issues: ["missing_terms"] },
      ],
    });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "issue", org_id: "org-1", order_ids: ["ho-1", "ho-2"] });
    });

    expect(toast.success).toHaveBeenCalledWith("Issued 1 contract");
    // Only the genuinely-failed order (ho-2) counts toward "failed to issue" --
    // the documenso_failed order (ho-1) does not inflate this count.
    expect(toast.error).toHaveBeenCalledWith(
      "1 contract failed to issue: Add terms in Settings before issuing",
    );
    expect(toast.warning).toHaveBeenCalledWith("1 contract issued, but countersign delivery failed");
  });

  it("stays silent (no toast) for preview", async () => {
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ pdf_base64: "abc" });
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync({ action: "preview", org_id: "org-1", order_id: "ho-1" });
    });

    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("does NOT invalidate hire-orders for read-only actions, but does for draft, issue, draft-manual, draft-batch, and resend", async () => {
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    // The debounced live-preview cycle on HireOrderEditPage calls `preview`
    // roughly every 800ms while a producer types -- invalidating the whole
    // ['hire-orders'] domain on every tick storms the table/KPI/nav-count/
    // detail queries for a read-only action that changes nothing.
    vi.mocked(invokeHireOrderAction).mockResolvedValue({ pdf_base64: "abc" });
    await act(async () => {
      await result.current.mutateAsync({ action: "preview", org_id: "org-1", order_id: "ho-1" });
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ url: "https://signed.example/ho-1.pdf" });
    await act(async () => {
      await result.current.mutateAsync({ action: "download-url", org_id: "org-1", order_id: "ho-1" });
    });
    expect(invalidateSpy).not.toHaveBeenCalled();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ created: ["ho-1"], skipped: [] });
    await act(async () => {
      await result.current.mutateAsync({ action: "draft", org_id: "org-1" });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
    invalidateSpy.mockClear();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ issued: ["ho-1"], failed: [] });
    await act(async () => {
      await result.current.mutateAsync({ action: "issue", org_id: "org-1", order_ids: ["ho-1"] });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
    invalidateSpy.mockClear();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ id: "ho-new" });
    await act(async () => {
      await result.current.mutateAsync({ action: "draft-manual", org_id: "org-1", manual: {} });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
    invalidateSpy.mockClear();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ created: ["ho-batch"], skipped: [], errors: [] });
    await act(async () => {
      await result.current.mutateAsync({ action: "draft-batch", org_id: "org-1", artists: [], manual: {} });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
    invalidateSpy.mockClear();

    vi.mocked(invokeHireOrderAction).mockResolvedValue({ sent_at: "2026-06-01T12:00:00.000Z" });
    await act(async () => {
      await result.current.mutateAsync({ action: "resend", org_id: "org-1", order_id: "ho-1" });
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
  });

  it("toasts an error on failure", async () => {
    vi.mocked(invokeHireOrderAction).mockRejectedValue(new Error("network down"));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useHireOrderAction(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ action: "draft", org_id: "org-1" })).rejects.toThrow();
    });

    expect(toast.error).toHaveBeenCalledWith("network down");
  });
});

describe("useMarkCountersigned", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calls updateHireOrderStatus with countersigned, toasts, and invalidates hire-orders", async () => {
    vi.mocked(updateHireOrderStatus).mockResolvedValue(undefined);
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useMarkCountersigned(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync("ho-1");
    });

    expect(updateHireOrderStatus).toHaveBeenCalledWith(expect.anything(), "ho-1", "countersigned");
    expect(toast.success).toHaveBeenCalledWith("Contract marked as countersigned");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
  });

  it("toasts an error on failure", async () => {
    vi.mocked(updateHireOrderStatus).mockRejectedValue(new Error("stale"));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useMarkCountersigned(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync("ho-1")).rejects.toThrow();
    });

    expect(toast.error).toHaveBeenCalledWith("stale");
  });
});

describe("useUpdateHireOrderDraft", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calls updateHireOrderDraft with id + patch + expected version, invalidates hire-orders, and stays silent on success", async () => {
    vi.mocked(updateHireOrderDraft).mockResolvedValue({ updatedAt: "v2" });
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useUpdateHireOrderDraft(), { wrapper: Wrapper });

    const patch = { data: { fee: { value: 100, source: "manual" as const } } };
    await act(async () => {
      await expect(result.current.mutateAsync({ id: "ho-1", patch, expectedUpdatedAt: "v1" }))
        .resolves.toEqual({ updatedAt: "v2" });
    });

    expect(updateHireOrderDraft).toHaveBeenCalledWith(expect.anything(), "ho-1", patch, "v1");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("toasts an error on failure", async () => {
    vi.mocked(updateHireOrderDraft).mockRejectedValue(new Error("stale"));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useUpdateHireOrderDraft(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ id: "ho-1", patch: { data: {} }, expectedUpdatedAt: "v1" })).rejects.toThrow();
    });

    expect(toast.error).toHaveBeenCalledWith("stale");
  });

  it("falls back to the translated save error when the error has no message", async () => {
    vi.mocked(updateHireOrderDraft).mockRejectedValue(new Error(""));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useUpdateHireOrderDraft(), { wrapper: Wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ id: "ho-1", patch: { data: {} }, expectedUpdatedAt: "v1" })).rejects.toThrow();
    });
    expect(toast.error).toHaveBeenCalledWith("Could not save the changes to this contract");
  });

  it("on a conflict, toasts the reload message and its Reload action refetches hire orders", async () => {
    vi.mocked(updateHireOrderDraft).mockRejectedValue(new HireOrderConflictError());
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useUpdateHireOrderDraft(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ id: "ho-1", patch: { data: {} }, expectedUpdatedAt: "v1" }))
        .rejects.toBeInstanceOf(HireOrderConflictError);
    });

    expect(toast.error).toHaveBeenCalledTimes(1);
    const [title, opts] = vi.mocked(toast.error).mock.calls[0] as [string, {
      id: string; description: string; action: { label: string; onClick: (e: unknown) => Promise<void> };
    }];
    expect(title).toBe("Someone else changed this contract");
    expect(opts.description).toBe(
      "Your change was not saved. Reload to get their changes, then save again. What you typed stays here.",
    );
    // One toast per order, so repeated failed saves update it instead of stacking.
    expect(opts.id).toBe("hire-order-conflict-ho-1");
    expect(opts.action.label).toBe("Reload");

    // Reload keeps the toast up while it refetches, then dismisses it.
    invalidateSpy.mockClear().mockResolvedValue(undefined);
    const event = { preventDefault: vi.fn() };
    await act(async () => { await opts.action.onClick(event as never); });
    expect(event.preventDefault).toHaveBeenCalled();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] }, { throwOnError: true });
    expect(toast.dismiss).toHaveBeenCalledWith("hire-order-conflict-ho-1");
  });

  it("when the Reload refetch fails, the conflict toast turns into a reload error", async () => {
    vi.mocked(updateHireOrderDraft).mockRejectedValue(new HireOrderConflictError());
    const { Wrapper, qc } = wrapper();
    const { result } = renderHook(() => useUpdateHireOrderDraft(), { wrapper: Wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ id: "ho-1", patch: { data: {} }, expectedUpdatedAt: "v1" })).rejects.toThrow();
    });
    const opts = vi.mocked(toast.error).mock.calls[0][1] as unknown as { action: { onClick: (e: unknown) => Promise<void> } };
    vi.mocked(toast.error).mockClear();
    vi.spyOn(qc, "invalidateQueries").mockRejectedValue(new Error("offline"));

    await act(async () => { await opts.action.onClick({ preventDefault: vi.fn() }); });
    expect(toast.dismiss).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      "Could not reload. Check your connection and try again.",
      { id: "hire-order-conflict-ho-1" },
    );
  });
});

describe("useVoidHireOrder", () => {
  beforeEach(() => vi.clearAllMocks());

  it("calls updateHireOrderStatus with void, toasts, and invalidates hire-orders", async () => {
    vi.mocked(updateHireOrderStatus).mockResolvedValue(undefined);
    const { Wrapper, qc } = wrapper();
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useVoidHireOrder(), { wrapper: Wrapper });

    await act(async () => {
      await result.current.mutateAsync("ho-1");
    });

    expect(updateHireOrderStatus).toHaveBeenCalledWith(expect.anything(), "ho-1", "void");
    expect(toast.success).toHaveBeenCalledWith("Contract voided");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["hire-orders"] });
  });

  it("toasts an error on failure", async () => {
    vi.mocked(updateHireOrderStatus).mockRejectedValue(new Error("stale"));
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useVoidHireOrder(), { wrapper: Wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync("ho-1")).rejects.toThrow();
    });

    expect(toast.error).toHaveBeenCalledWith("stale");
  });
});
